// The app's shell view (replaces the template's CapacitorView.swift at build time; see .github/workflows/app-ios*.yml).
// Besides showing the site, it registers the app's own plugin: PrayerAlarm — «تنبيه الصلاة», a real alarm (AlarmKit,
// iOS 26+) at the adhan asking the reader to silence his phone, again a few minutes later unless he taps «صمّتُّه».
// The site (js/prayer-alarm.js) reckons the prayer times and hands the alarms over; this side schedules them, and on
// «صمّتُّه» cancels the rest of that prayer's reminders. Each tap is logged with the alarm's time, for the trial.
import SwiftUI
import Capacitor
import UserNotifications
import CoreLocation
import AppIntents
import Speech
import AVFoundation
import CarPlay
import MediaPlayer
import EventKit
import AuthenticationServices
import CryptoKit
#if canImport(AlarmKit)
import AlarmKit
#endif

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        LTBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class LTBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PrayerAlarmPlugin())
        PANoteActions.shared.install()
        PAOpen.watch()
    }
}

// the reminders that are notifications carry «أعِد التذكير» (long press or pull down on the notification), as the bell
// does: it shows the same reminder again after the minutes set (Dec 9 2026 — those at home who miss the adhan).
// Ours are the only notifications of this app, so its delegate is ours; it also lets them show while the app is open.
final class PANoteActions: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PANoteActions()
    static let category = "lt-pa-r", again = "lt-again"
    func install() {
        let c = UNUserNotificationCenter.current()
        let act = UNNotificationAction(identifier: Self.again, title: "أعِد التذكير", options: [])
        c.setNotificationCategories([UNNotificationCategory(identifier: Self.category, actions: [act], intentIdentifiers: [], options: [])])
        c.delegate = self
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .list, .sound])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler done: @escaping () -> Void) {
        defer { done() }
        // a wird's reminder opened (ختمة الصلوات): the Mushaf goes to its first page when the app comes up — the page is
        // kept, and the page takes it (takeOpen) (the owner, Dec 10 2026)
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
           let pg = response.notification.request.content.userInfo["page"] as? Int, pg > 0 {
            UserDefaults.standard.set(pg, forKey: "lt_open_page")
            UserDefaults.standard.set((response.notification.request.content.userInfo["kh"] as? String) ?? "", forKey: "lt_open_kh")
            return
        }
        guard response.actionIdentifier == Self.again else { return }
        let old = response.notification.request.content
        let mins = max(1, (old.userInfo["again"] as? Int) ?? 5)
        let ct = UNMutableNotificationContent()
        ct.title = old.title; ct.body = old.body; ct.sound = old.sound; ct.categoryIdentifier = Self.category; ct.userInfo = old.userInfo
        // «lt-pr-»: not among the «lt-pa-» that a new plan clears
        center.add(UNNotificationRequest(identifier: "lt-pr-\(Int(Date().timeIntervalSince1970))", content: ct,
                                         trigger: UNTimeIntervalNotificationTrigger(timeInterval: TimeInterval(mins * 60), repeats: false))) { _ in }
    }
}

// what is scheduled (alarm id → its prayer, time and group) and the trial's log, kept in the app's own defaults
enum PAStore {
    static let mapKey = "lt_palarm_map"
    static let logKey = "lt_palarm_log"
    static func map() -> [String: [String: Any]] {
        (UserDefaults.standard.dictionary(forKey: mapKey) as? [String: [String: Any]]) ?? [:]
    }
    static func setMap(_ m: [String: [String: Any]]) { UserDefaults.standard.set(m, forKey: mapKey) }
    static func log() -> [[String: Any]] { (UserDefaults.standard.array(forKey: logKey) as? [[String: Any]]) ?? [] }
    static func addLog(_ e: [String: Any]) {
        var a = log()
        a.append(e)
        if a.count > 400 { a.removeFirst(a.count - 400) }
        UserDefaults.standard.set(a, forKey: logKey)
    }
    // silencing the phone (Shortcuts does it; these say what, and until when): [[at, action, until]] in ms;
    // action: "dnd" (Do Not Disturb until), "airOn", "airOff", "silOn", "silOff" (the silent mode)
    static let silKey = "lt_palarm_sil"
    static func silEvents() -> [[String: Any]] { (UserDefaults.standard.array(forKey: silKey) as? [[String: Any]]) ?? [] }
    static func setSilEvents(_ a: [[String: Any]]) { UserDefaults.standard.set(a, forKey: silKey) }
    static func addSilEvent(_ e: [String: Any]) {
        var a = silEvents().filter { (($0["at"] as? Double) ?? 0) > (Date().timeIntervalSince1970 - 86400) * 1000 }
        a.append(e)
        setSilEvents(a)
    }
    // the event for now: the nearest within three minutes
    static func silNow() -> [String: Any]? {
        let now = Date().timeIntervalSince1970 * 1000
        return silEvents().filter { abs((($0["at"] as? Double) ?? 0) - now) <= 180000 }
            .min { abs((($0["at"] as? Double) ?? 0) - now) < abs((($1["at"] as? Double) ?? 0) - now) }
    }
    // the signals answered in their order (build 40, the owner's phone Dec 17 2026): the shortcut runs once for each
    // signal, and asks «what now?»; the nearest by time gave two runs a moment apart the same answer (Do Not Disturb
    // off, then the airplane mode on: one was lost). Now each run is given the oldest not answered yet — within three
    // minutes back and a few seconds ahead — and it is marked answered; nothing waiting: nothing to do
    static let lastKey = "lt_sil_last"
    static func silTake() -> [String: Any]? {
        let now = Date().timeIntervalSince1970 * 1000
        var a = silEvents(), best = -1
        for (i, e) in a.enumerated() {
            let at = (e["at"] as? Double) ?? 0
            if (e["done"] as? Bool) == true || at > now + 5000 || at < now - 180000 { continue }
            if best < 0 || at < ((a[best]["at"] as? Double) ?? 0) { best = i }
        }
        if best < 0 { return nil }
        a[best]["done"] = true
        setSilEvents(a)
        var e = a[best]; e["answered"] = now
        UserDefaults.standard.set(e, forKey: lastKey)
        return e
    }
    // the one just answered (the shortcut asks its end right after)
    static func silLast() -> [String: Any]? {
        guard let e = UserDefaults.standard.dictionary(forKey: lastKey), let t = e["answered"] as? Double,
              Date().timeIntervalSince1970 * 1000 - t < 180000 else { return nil }
        return e
    }
    // the signal Shortcuts listens for: a notification from the app (silent, but for the end of the airplane mode)
    static func signal(_ action: String, at: Double?, until: Double, manual: Bool = false) {
        let ct = UNMutableNotificationContent()
        let f = DateFormatter(); f.locale = Locale(identifier: "ar"); f.dateFormat = "h:mm"
        let u = f.string(from: Date(timeIntervalSince1970: until / 1000))
        let open = until <= Date().timeIntervalSince1970 * 1000 + 2000   // on with no end of its own (the large clock's)
        switch action {
        case "airOn": ct.title = open ? "وضع الطيران" : "وضع الطيران حتى " + u
        case "airOff": ct.title = "انتهى وضع الطيران"
        case "silOn": ct.title = open ? "الصامت" : "الصامت حتى " + u
        case "silOff": ct.title = "انتهى الصامت"
        // Do Not Disturb with no end of its own, and its end (the owner, Dec 17 2026: a signal to turn it on, another to
        // turn it off — as the airplane and the silent modes have)
        case "dndOn": ct.title = "عدم الإزعاج"
        case "dndOff": ct.title = "انتهى عدم الإزعاج"
        default: ct.title = "تصميت الجوال حتى " + u
        }
        var trig: UNNotificationTrigger? = nil
        if let at = at, at > Date().timeIntervalSince1970 * 1000 + 5000 {
            let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date(timeIntervalSince1970: at / 1000))
            trig = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
        }
        let req = UNNotificationRequest(identifier: (manual ? "lt-pm-" : "lt-ps-") + "\(action)-\(Int(at ?? Date().timeIntervalSince1970 * 1000))", content: ct, trigger: trig)
        UNUserNotificationCenter.current().add(req) { _ in }
    }
    // the end's backup (the owner, Dec 9 2026): two minutes after the end, shown only if the shortcut did not answer it —
    // the shortcut asks «إجراء التصميت الآن» at the end, and that cancels it. It is set only when the shortcut answered the
    // start (Dec 10 2026: a tester without the shortcut got «لم يُطفأ وضع الطيران» at each prayer, though nothing was turned on)
    static func backup(_ action: String, at: Double, manual: Bool) {
        let bt = UNMutableNotificationContent()
        if action == "airOff" { bt.title = "لم يُطفأ وضع الطيران تلقائيًا"; bt.body = "أطفئه من مركز التحكم." }
        else { bt.title = "لم يُطفأ الصامت تلقائيًا"; bt.body = "أطفئه من زر الجوال أو مركز التحكم." }
        bt.sound = .default
        let bAt = Date(timeIntervalSince1970: at / 1000 + 120)
        let bc = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: bAt)
        let br = UNNotificationRequest(identifier: (manual ? "lt-pq-" : "lt-pb-") + "\(action)-\(Int(at))", content: bt,
                                       trigger: UNCalendarNotificationTrigger(dateMatching: bc, repeats: false))
        UNUserNotificationCenter.current().add(br) { _ in }
    }
    // the shortcut answered an end: no backup, and the end's signal leaves the list
    static func endAnswered() {
        let c = UNUserNotificationCenter.current()
        let soon = Date().addingTimeInterval(600)
        c.getPendingNotificationRequests { reqs in
            let ids = reqs.filter { r in
                guard r.identifier.hasPrefix("lt-pb-") || r.identifier.hasPrefix("lt-pq-") else { return false }
                guard let t = (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() else { return true }
                return t <= soon
            }.map { $0.identifier }
            c.removePendingNotificationRequests(withIdentifiers: ids)
        }
        c.getDeliveredNotifications { ns in
            c.removeDeliveredNotifications(withIdentifiers: ns.map { $0.request.identifier }.filter { ($0.hasPrefix("lt-ps-") || $0.hasPrefix("lt-pm-")) && ($0.contains("airOff") || $0.contains("silOff")) })
        }
    }

    static func note(_ id: String, action: String) {
        let v = map()[id] ?? [:]
        addLog(["id": id, "group": (v["group"] as? String) ?? "", "prayer": (v["prayer"] as? String) ?? "",
                "at": (v["at"] as? Double) ?? 0, "pressed": Date().timeIntervalSince1970 * 1000, "action": action])
    }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct PAMeta: AlarmMetadata {
    var group: String
}

// one bell: its title, its stop button («إيقاف», or «أعدتُه» on the bell after the prayer) and «أعِد التذكير»
@available(iOS 26.0, *)
enum PABell {
    static func schedule(at: Double, title: String, group: String, prayer: String, stop: String, again: Double,
                         second: String = "again", until: Double = 0, sound: String = "") async throws -> String {
        let u = UUID()
        let back = stop != "إيقاف" && stop != "صمّتُّه"
        let stopB = AlarmButton(text: LocalizedStringResource(String.LocalizationValue(stop)), textColor: .white,
                                systemImageName: back ? "bell.fill" : "stop.fill")
        let againB = second == "dnd" ? AlarmButton(text: "صمّت الجوال", textColor: .white, systemImageName: "moon.fill")
            : second == "air" ? AlarmButton(text: "وضع الطيران", textColor: .white, systemImageName: "airplane")
            : AlarmButton(text: "أعِد التذكير", textColor: .white, systemImageName: "arrow.clockwise")
        let alert = AlarmPresentation.Alert(title: LocalizedStringResource(String.LocalizationValue(title)),
                                            stopButton: stopB, secondaryButton: againB, secondaryButtonBehavior: .custom)
        let attrs = AlarmAttributes<PAMeta>(presentation: AlarmPresentation(alert: alert), metadata: PAMeta(group: group),
                                            tintColor: Color(red: 0.93, green: 0.76, blue: 0.33))
        let conf = AlarmManager.AlarmConfiguration<PAMeta>(
            schedule: .fixed(Date(timeIntervalSince1970: at / 1000)), attributes: attrs,
            stopIntent: PAStopIntent(alarmID: u.uuidString),
            secondaryIntent: second == "again" ? PALaterIntent(alarmID: u.uuidString) as any LiveActivityIntent : PASilenceButtonIntent(alarmID: u.uuidString),
            // the bell's sound (the owner, Dec 10 2026): the phone's, or none (a silent bell — its buttons without a sound,
            // for the mosque), or a short soft tone; both are files in the app (app/native/sounds)
            sound: sound.isEmpty ? .default : .named(sound))
        _ = try await AlarmManager.shared.schedule(id: u, configuration: conf)
        var map = PAStore.map()
        map[u.uuidString] = ["at": at, "group": group, "prayer": prayer, "title": title, "stop": stop, "again": again,
                             "second": second, "until": until, "sound": sound]
        PAStore.setMap(map)
        return u.uuidString
    }
}

// «صمّتُّه»: this alarm stops, and the reminders still to come for the same prayer are cancelled
@available(iOS 26.0, *)
struct PAStopIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "إيقاف"
    static let openAppWhenRun: Bool = false
    static let isDiscoverable: Bool = false
    @Parameter(title: "id") var alarmID: String
    init() { self.alarmID = "" }
    init(alarmID: String) { self.alarmID = alarmID }
    func perform() async throws -> some IntentResult {
        PAStore.note(alarmID, action: "silenced")
        let m = AlarmManager.shared
        if let u = UUID(uuidString: alarmID) { try? m.stop(id: u) }
        var map = PAStore.map()
        let g = map[alarmID]?["group"] as? String
        for (id, v) in map where id != alarmID && g != nil && (v["group"] as? String) == g {
            if let u = UUID(uuidString: id) { try? m.cancel(id: u) }
            map.removeValue(forKey: id)
        }
        map.removeValue(forKey: alarmID)
        PAStore.setMap(map)
        return .result()
    }
}

// «لاحقًا»: this alarm stops; the next reminder of the prayer (if any was chosen) still comes
@available(iOS 26.0, *)
struct PALaterIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "أعِد التذكير"
    static let openAppWhenRun: Bool = false
    static let isDiscoverable: Bool = false
    @Parameter(title: "id") var alarmID: String
    init() { self.alarmID = "" }
    init(alarmID: String) { self.alarmID = alarmID }
    func perform() async throws -> some IntentResult {
        PAStore.note(alarmID, action: "later")
        if let u = UUID(uuidString: alarmID) { try? AlarmManager.shared.stop(id: u) }
        var map = PAStore.map()
        let v = map[alarmID] ?? [:]
        map.removeValue(forKey: alarmID)
        PAStore.setMap(map)
        // «أعِد التذكير»: the same bell again after the minutes chosen
        let mins = (v["again"] as? Double) ?? 5
        _ = try? await PABell.schedule(at: (Date().timeIntervalSince1970 + mins * 60) * 1000,
                                       title: (v["title"] as? String) ?? "حان وقت الصلاة", group: (v["group"] as? String) ?? "",
                                       prayer: (v["prayer"] as? String) ?? "", stop: (v["stop"] as? String) ?? "إيقاف", again: mins,
                                       sound: (v["sound"] as? String) ?? "")
        return .result()
    }
}

// «صمّت الجوال» / «وضع الطيران» on a bell: it stops, the prayer's other bells are cancelled, and the signal goes now
@available(iOS 26.0, *)
struct PASilenceButtonIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "صمّت الجوال"
    static let openAppWhenRun: Bool = false
    static let isDiscoverable: Bool = false
    @Parameter(title: "id") var alarmID: String
    init() { self.alarmID = "" }
    init(alarmID: String) { self.alarmID = alarmID }
    func perform() async throws -> some IntentResult {
        var map = PAStore.map()
        let v = map[alarmID] ?? [:]
        PAStore.note(alarmID, action: (v["second"] as? String) == "air" ? "air" : "dnd")
        let m = AlarmManager.shared
        if let u = UUID(uuidString: alarmID) { try? m.stop(id: u) }
        // all the prayer's bells (its group: «date-prayer-reminder»): silenced, it needs no more
        let g = (v["group"] as? String).map { $0.components(separatedBy: "-").dropLast().joined(separator: "-") + "-" }
        for (id, w) in map where id != alarmID && g != nil && ((w["group"] as? String) ?? "").hasPrefix(g!) {
            if let u = UUID(uuidString: id) { try? m.cancel(id: u) }
            map.removeValue(forKey: id)
        }
        map.removeValue(forKey: alarmID)
        PAStore.setMap(map)
        let now = Date().timeIntervalSince1970 * 1000
        var until = (v["until"] as? Double) ?? 0
        if until <= now { until = now + 25 * 60000 }
        if (v["second"] as? String) == "air" {
            PAStore.addSilEvent(["at": now, "action": "airOn", "until": until, "manual": true])
            PAStore.addSilEvent(["at": until, "action": "airOff", "until": until, "manual": true])
            PAStore.signal("airOn", at: nil, until: until, manual: true)
            PAStore.signal("airOff", at: until, until: until, manual: true)
        } else {
            PAStore.addSilEvent(["at": now, "action": "dnd", "until": until, "manual": true])
            PAStore.signal("dnd", at: nil, until: until, manual: true)
        }
        return .result()
    }
}
#endif

// for the user's shortcut (Shortcuts app): what to do now, and until when — the app decides, the shortcut acts
struct PASilenceActionIntent: AppIntent {
    static let title: LocalizedStringResource = "إجراء التصميت الآن"
    static let description = IntentDescription("من مصحف العهد: ماذا يُفعل بالجوال الآن — تصميت، أو تشغيل عدم الإزعاج أو إطفاؤه، أو تشغيل وضع الطيران أو الصامت، أو إطفاؤهما، أو لا شيء.")
    static let openAppWhenRun: Bool = false
    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let e0 = PAStore.silTake()
        let a = (e0?["action"] as? String) ?? ""
        // the shortcut is there and runs: the app stops asking for it (the owner, Dec 9 2026)
        UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: "lt_sc_seen")
        if a == "airOff" || a == "silOff" { PAStore.endAnswered() }
        // it turned the airplane mode or the silent mode on: now, and only now, the end has a backup
        if a == "airOn" || a == "silOn", let e = e0, let u = e["until"] as? Double, u > Date().timeIntervalSince1970 * 1000 {
            PAStore.backup(a == "airOn" ? "airOff" : "silOff", at: u, manual: (e["manual"] as? Bool) ?? false)
        }
        // every answer the shortcut may meet, made now so a later shortcut needs no new build (the owner, Dec 17 2026):
        // Do Not Disturb till a time («تصميت»), on with no end, off; the airplane mode and the silent mode, on and off
        let names: [String: String] = ["dnd": "تصميت", "dndOn": "تشغيل عدم الإزعاج", "dndOff": "إطفاء عدم الإزعاج",
                                       "airOn": "تشغيل وضع الطيران", "airOff": "إطفاء وضع الطيران",
                                       "silOn": "تشغيل الصامت", "silOff": "إطفاء الصامت"]
        let r = names[a] ?? "لا شيء"
        return .result(value: r)
    }
}

struct PASilenceUntilIntent: AppIntent {
    static let title: LocalizedStringResource = "وقت انتهاء التصميت"
    static let description = IntentDescription("من مصحف العهد: الوقت الذي يعود فيه الجوال إلى وضعه.")
    static let openAppWhenRun: Bool = false
    func perform() async throws -> some IntentResult & ReturnsValue<Date> {
        let u = ((PAStore.silLast() ?? PAStore.silNow())?["until"] as? Double) ?? (Date().timeIntervalSince1970 + 25 * 60) * 1000
        return .result(value: Date(timeIntervalSince1970: u / 1000))
    }
}

@objc(PrayerAlarmPlugin)
// the compass for the qibla (js/qibla.js asks «heading» a few times a second while its page is open): the phone's
// heading from true north, and how sure the phone is of it (degrees of error; less is better)
final class PAHeading: NSObject, CLLocationManagerDelegate {
    static let shared = PAHeading()
    let m = CLLocationManager()
    var last: CLHeading?
    override init() { super.init(); m.delegate = self; m.headingFilter = 0.5 }
    func start() {
        if m.authorizationStatus == .notDetermined { m.requestWhenInUseAuthorization() }
        if CLLocationManager.headingAvailable() { m.startUpdatingHeading() }
    }
    func stop() { m.stopUpdatingHeading() }
    func locationManager(_ manager: CLLocationManager, didUpdateHeading h: CLHeading) { last = h }
    func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { false }
}

// the place for the prayer times and the qibla, from the phone itself: one permission prompt (the app's, in the
// phone's language) rather than the web view's own, which asks again for the site in English (the owner, Dec 9 2026)
final class PALocate: NSObject, CLLocationManagerDelegate {
    static let shared = PALocate()
    let m = CLLocationManager()
    var waiting: [CAPPluginCall] = []
    override init() { super.init(); m.delegate = self; m.desiredAccuracy = kCLLocationAccuracyKilometer }
    func ask(_ call: CAPPluginCall) {
        waiting.append(call)
        switch m.authorizationStatus {
        case .notDetermined: m.requestWhenInUseAuthorization()
        case .denied, .restricted: finish(nil, "denied")
        default: m.requestLocation()
        }
    }
    func finish(_ l: CLLocation?, _ err: String?) {
        let w = waiting; waiting = []
        for c in w { if let l = l { c.resolve(["lat": l.coordinate.latitude, "lng": l.coordinate.longitude]) } else { c.reject(err ?? "failed") } }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if waiting.isEmpty { return }
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: manager.requestLocation()
        case .denied, .restricted: finish(nil, "denied")
        default: break
        }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) { finish(locations.last, nil) }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { if !waiting.isEmpty { finish(manager.location, manager.location == nil ? "failed" : nil) } }
}

// a link the app was opened by (the widget's «القبلة»: ltestament://qibla), kept until the page asks for it
enum PAOpen {
    static var url: String?
    static var obs: NSObjectProtocol?
    static func watch() {
        if obs != nil { return }
        if let u = ApplicationDelegateProxy.shared.lastURL { url = u.absoluteString }   // opened cold by the link
        obs = NotificationCenter.default.addObserver(forName: Notification.Name.capacitorOpenURL, object: nil, queue: .main) { n in
            if let d = n.object as? [String: Any], let u = d["url"] as? URL { url = u.absoluteString }
        }
    }
}

public class PrayerAlarmPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PrayerAlarmPlugin"
    public let jsName = "PrayerAlarm"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelAll", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "log", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearLog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notesStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notesRequest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleNotes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSilence", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "silenceTest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "headingStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "heading", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "headingStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pendingOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shortcutStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "brightness", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "locate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dhikrStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dhikrStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "carSync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "carHeard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "silVer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calRequest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calDelete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calDropAll", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleOK", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise)
    ]

    // «مواعيدي ومهامي» in the phone's own Calendar and Reminders (the owner, Dec 17 2026), when the reader chooses it:
    // a calendar and a reminders list of the app's own (named by the page), the only place they are kept — read from
    // there each time, written there; the reader's other calendars are never read
    // the silencing's signals in a queue, and each mode's on and off a signal of its own (build 40)
    @objc func silVer(_ call: CAPPluginCall) { call.resolve(["v": 2]) }
    // «المتابعة بحساب Apple» (the first opening, build 41): Apple's own sheet; the site hands the identity token to
    // Supabase (signInWithIdToken) with the raw nonce, whose SHA-256 Apple signed into the token
    @objc func appleOK(_ call: CAPPluginCall) { call.resolve(["ok": true]) }
    @objc func appleSignIn(_ call: CAPPluginCall) {
        let raw = call.getString("nonce") ?? ""
        DispatchQueue.main.async { LTApple.shared.start(call, nonce: raw, anchor: self.bridge?.viewController?.view.window) }
    }
    @objc func calStatus(_ call: CAPPluginCall) {
        call.resolve(["ev": LTCal.authName(.event), "rem": LTCal.authName(.reminder)])
    }
    @objc func calRequest(_ call: CAPPluginCall) {
        LTCal.request { ev, rem in call.resolve(["ev": ev, "rem": rem]) }
    }
    @objc func calList(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "مصحف العهد"
        LTCal.list(name: name) { items in call.resolve(["items": items]) }
    }
    @objc func calSave(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "مصحف العهد"
        guard let o = call.getObject("item") else { call.reject("no item"); return }
        do { let id = try LTCal.save(o, name: name); call.resolve(["id": id]) }
        catch { call.reject(error.localizedDescription) }
    }
    @objc func calDelete(_ call: CAPPluginCall) {
        LTCal.remove(call.getString("id") ?? "")
        call.resolve()
    }
    @objc func calDropAll(_ call: CAPPluginCall) {
        LTCal.dropAll(name: call.getString("name") ?? "مصحف العهد")
        call.resolve()
    }

    // CarPlay (Dec 11 2026): the page hands over what the car shows (the khatmas' wird, the surahs, the reciters,
    // the Mushaf's page map); the car plays by itself, natively, even with the phone locked and the app not opened.
    // The pages heard in full are kept here until the page takes them (carHeard) and marks them in their khatma.
    @objc func carSync(_ call: CAPPluginCall) {
        LTCar.setData(call.options as? [String: Any] ?? [:])
        call.resolve()
    }
    @objc func carHeard(_ call: CAPPluginCall) {
        call.resolve(["list": LTCar.takeHeard()])
    }

    // عدّاد الأذكار (the owner, Dec 11 2026): the phone's own speech recognition (Apple, Arabic, on the phone when it can),
    // heard without end — each stretch is sent to the page as text («dhikr» events), which counts the phrases in it.
    // A recognition runs a minute at most, so it is begun again every 50 seconds (and after any end), the microphone kept.
    var dzRec: SFSpeechRecognizer? = nil, dzEng: AVAudioEngine? = nil, dzReq: SFSpeechAudioBufferRecognitionRequest? = nil
    var dzTask: SFSpeechRecognitionTask? = nil, dzOn = false, dzGen = 0, dzTimer: Timer? = nil
    // «الكاتب» (the owner, Dec 18 2026: «مهم يلتزم بالإملاء وعلامات الترقيم»): the same listening, writing — with the
    // recognizer's own punctuation, and Apple's fuller recognition where the phone's own is thinner (the adhkar's
    // counting keeps neither: it wants the bare words, on the phone)
    var dzWrite = false
    @objc func dhikrStart(_ call: CAPPluginCall) {
        dzWrite = call.getBool("write") ?? false
        SFSpeechRecognizer.requestAuthorization { st in
            DispatchQueue.main.async {
                guard st == .authorized else { call.resolve(["ok": false, "why": "speech"]); return }
                AVAudioSession.sharedInstance().requestRecordPermission { ok in
                    DispatchQueue.main.async {
                        guard ok else { call.resolve(["ok": false, "why": "mic"]); return }
                        do {
                            try self.dzAudio(); self.dzOn = true; try self.dzBegin()
                            UIApplication.shared.isIdleTimerDisabled = true
                            call.resolve(["ok": true, "device": self.dzRec?.supportsOnDeviceRecognition ?? false])
                        } catch { self.dzEnd(); call.resolve(["ok": false, "why": "start"]) }
                    }
                }
            }
        }
    }
    @objc func dhikrStop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.dzEnd(); call.resolve() } }
    func dzAudio() throws {
        let s = AVAudioSession.sharedInstance()
        try s.setCategory(.playAndRecord, mode: .measurement, options: [.mixWithOthers, .defaultToSpeaker])
        try s.setActive(true, options: .notifyOthersOnDeactivation)
        let eng = dzEng ?? AVAudioEngine(); dzEng = eng
        let inp = eng.inputNode; inp.removeTap(onBus: 0)
        inp.installTap(onBus: 0, bufferSize: 1024, format: inp.outputFormat(forBus: 0)) { [weak self] b, _ in self?.dzReq?.append(b) }
        if !eng.isRunning { eng.prepare(); try eng.start() }
    }
    func dzBegin() throws {
        if dzRec == nil { dzRec = SFSpeechRecognizer(locale: Locale(identifier: "ar-SA")) }
        guard let rec = dzRec, rec.isAvailable else { throw NSError(domain: "dz", code: 1) }
        dzReq?.endAudio(); dzTask?.cancel()
        let req = SFSpeechAudioBufferRecognitionRequest(); req.shouldReportPartialResults = true
        if rec.supportsOnDeviceRecognition && !dzWrite { req.requiresOnDeviceRecognition = true }
        if #available(iOS 16.0, *) { req.addsPunctuation = dzWrite }
        if dzWrite { req.taskHint = .dictation }
        dzReq = req; dzGen += 1
        let gen = dzGen
        dzTask = rec.recognitionTask(with: req) { [weak self] res, err in
            guard let self = self else { return }
            if let r = res { self.notifyListeners("dhikr", data: ["text": r.bestTranscription.formattedString, "final": r.isFinal, "gen": gen]) }
            if err != nil || (res?.isFinal ?? false) {
                DispatchQueue.main.async { if self.dzOn && self.dzGen == gen { try? self.dzBegin() } }
            }
        }
        dzTimer?.invalidate()
        dzTimer = Timer.scheduledTimer(withTimeInterval: 50, repeats: false) { [weak self] _ in
            guard let self = self, self.dzOn, self.dzGen == gen else { return }
            try? self.dzBegin()
        }
    }
    func dzEnd() {
        dzOn = false; dzTimer?.invalidate(); dzTimer = nil
        dzReq?.endAudio(); dzTask?.cancel(); dzReq = nil; dzTask = nil
        if let e = dzEng { e.inputNode.removeTap(onBus: 0); if e.isRunning { e.stop() } }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    @objc func headingStart(_ call: CAPPluginCall) {
        DispatchQueue.main.async { PAHeading.shared.start(); call.resolve(["available": CLLocationManager.headingAvailable()]) }
    }
    @objc func heading(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let h = PAHeading.shared.last else { call.resolve(["ok": false]); return }
            call.resolve(["ok": true, "heading": h.trueHeading >= 0 ? h.trueHeading : h.magneticHeading, "accuracy": h.headingAccuracy, "true": h.trueHeading >= 0])
        }
    }
    @objc func headingStop(_ call: CAPPluginCall) { DispatchQueue.main.async { PAHeading.shared.stop(); call.resolve() } }
    @objc func locate(_ call: CAPPluginCall) { DispatchQueue.main.async { PALocate.shared.ask(call) } }
    // the page a wird's reminder asked for (opened from it), once
    @objc func takeOpen(_ call: CAPPluginCall) {
        let d = UserDefaults.standard, pg = d.integer(forKey: "lt_open_page"), kh = d.string(forKey: "lt_open_kh") ?? ""
        d.removeObject(forKey: "lt_open_page"); d.removeObject(forKey: "lt_open_kh")
        call.resolve(["page": pg, "kh": kh])
    }
    // the screen kept on while the Mushaf is open (the web's wake lock does not hold inside the app's view)
    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on; call.resolve() }
    }
    // the brightness chosen in the app; the phone's own is given back when the app is left, and the chosen one taken
    // again when it comes back
    static var brOwn: CGFloat? = nil, brMine: CGFloat? = nil, brWatch = false
    // the screen the app is shown on (its window's scene first; UIScreen.main is retired in newer iOS)
    static func scr(_ v: UIView?) -> UIScreen {
        if let s = v?.window?.windowScene?.screen { return s }
        if let s = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.screen }).first { return s }
        return UIScreen.main
    }
    @objc func brightness(_ call: CAPPluginCall) {
        let v = CGFloat(call.getDouble("value") ?? (call.getInt("value").map { Double($0) } ?? 1))
        DispatchQueue.main.async {
            let view = self.bridge?.viewController?.view
            let s = PrayerAlarmPlugin.scr(view)
            if PrayerAlarmPlugin.brOwn == nil { PrayerAlarmPlugin.brOwn = s.brightness }
            PrayerAlarmPlugin.brMine = max(0.02, min(1, v))
            s.brightness = PrayerAlarmPlugin.brMine!
            if !PrayerAlarmPlugin.brWatch {
                PrayerAlarmPlugin.brWatch = true
                let nc = NotificationCenter.default
                nc.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { _ in
                    if let o = PrayerAlarmPlugin.brOwn { PrayerAlarmPlugin.scr(view).brightness = o }
                }
                nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
                    let sc = PrayerAlarmPlugin.scr(view)
                    PrayerAlarmPlugin.brOwn = sc.brightness
                    if let m = PrayerAlarmPlugin.brMine { sc.brightness = m }
                }
            }
            // what the screen now says, so the page can tell whether it took
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                call.resolve(["asked": Double(PrayerAlarmPlugin.brMine!), "now": Double(PrayerAlarmPlugin.scr(view).brightness)])
            }
        }
    }
    // has the user's shortcut «تصميت الجوال» ever asked the app what to do (so it is added and runs)
    @objc func shortcutStatus(_ call: CAPPluginCall) {
        call.resolve(["seen": UserDefaults.standard.double(forKey: "lt_sc_seen")])
    }

    @objc func pendingOpen(_ call: CAPPluginCall) {
        DispatchQueue.main.async { let u = PAOpen.url; PAOpen.url = nil; call.resolve(u == nil ? [:] : ["url": u!]) }
    }

    #if canImport(AlarmKit)
    @available(iOS 26.0, *)
    static func authName(_ s: AlarmManager.AuthorizationState) -> String {
        switch s {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "unknown"
        }
    }
    #endif

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            call.resolve(["supported": true, "auth": PrayerAlarmPlugin.authName(AlarmManager.shared.authorizationState),
                          "scheduled": PAStore.map().count])
            return
        }
        #endif
        call.resolve(["supported": false])
    }

    @objc func request(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let s = try await AlarmManager.shared.requestAuthorization()
                    call.resolve(["auth": PrayerAlarmPlugin.authName(s)])
                } catch {
                    call.reject(error.localizedDescription)
                }
            }
            return
        }
        #endif
        call.resolve(["auth": "unsupported"])
    }

    // alarms: [{ at: ms since 1970, title, group, prayer }]; append: keep what is already scheduled (the trial alarm)
    @objc func schedule(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            let append = call.getBool("append") ?? false
            var items: [(Double, String, String, String, String, Double, String, Double)] = []
            var sounds: [String] = []
            for v in call.getArray("alarms") ?? [] {
                guard let o = v as? JSObject else { continue }
                let at = (o["at"] as? NSNumber)?.doubleValue ?? (o["at"] as? Double) ?? 0
                if at <= 0 { continue }
                let sd = (o["sound"] as? String) ?? ""
                sounds.append(sd == "silent" ? "lt-silent.wav" : sd == "tone" ? "lt-tone.wav" : "")
                items.append((at, (o["title"] as? String) ?? "حان وقت الصلاة", (o["group"] as? String) ?? "",
                              (o["prayer"] as? String) ?? "", (o["stop"] as? String) ?? "إيقاف",
                              (o["again"] as? NSNumber)?.doubleValue ?? (o["again"] as? Double) ?? 5,
                              (o["second"] as? String) ?? "again", (o["until"] as? NSNumber)?.doubleValue ?? (o["until"] as? Double) ?? 0))
            }
            Task {
                let m = AlarmManager.shared
                if !append {
                    for (id, _) in PAStore.map() { if let u = UUID(uuidString: id) { try? m.cancel(id: u) } }
                    // and any the list lost (an older build's, the bell after the prayer): every alarm the app has
                    for a in (try? m.alarms) ?? [] { try? m.cancel(id: a.id) }
                    PAStore.setMap([:])
                }
                var n = 0, errs = 0
                var first = ""
                for (ix, it) in items.enumerated() {
                    do {
                        _ = try await PABell.schedule(at: it.0, title: it.1, group: it.2, prayer: it.3, stop: it.4, again: it.5,
                                                      second: it.6, until: it.7, sound: ix < sounds.count ? sounds[ix] : "")
                        n += 1
                    } catch {
                        errs += 1
                        if first.isEmpty { first = error.localizedDescription }
                    }
                }
                call.resolve(["scheduled": n, "errors": errs, "firstError": first])
            }
            return
        }
        #endif
        call.reject("unsupported")
    }

    @objc func cancelAll(_ call: CAPPluginCall) {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            for (id, _) in PAStore.map() { if let u = UUID(uuidString: id) { try? AlarmManager.shared.cancel(id: u) } }
            for a in (try? AlarmManager.shared.alarms) ?? [] { try? AlarmManager.shared.cancel(id: a.id) }
        }
        #endif
        PAStore.setMap([:])
        call.resolve()
    }

    @objc func log(_ call: CAPPluginCall) {
        call.resolve(["entries": PAStore.log()])
    }

    // the reminders that are notifications (silent, or with a sound): local notifications, ours marked «lt-pa-»
    static func notifAuthName(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized, .provisional, .ephemeral: return "authorized"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "unknown"
        }
    }

    @objc func notesStatus(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { st in
            UNUserNotificationCenter.current().getPendingNotificationRequests { reqs in
                call.resolve(["auth": PrayerAlarmPlugin.notifAuthName(st.authorizationStatus),
                              "pending": reqs.filter { $0.identifier.hasPrefix("lt-pa-") }.count, "allPending": reqs.count])
            }
        }
    }

    @objc func notesRequest(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            call.resolve(["auth": ok ? "authorized" : "denied"])
        }
    }

    // notes: [{ at: ms, title, body, sound: bool }]; all of ours scheduled before are replaced
    @objc func scheduleNotes(_ call: CAPPluginCall) {
        let c = UNUserNotificationCenter.current()
        var items: [(Double, String, String, Bool)] = []
        var opens: [(Int, String)] = []
        let againMin = call.getInt("again") ?? 5
        for v in call.getArray("notes") ?? [] {
            guard let o = v as? JSObject else { continue }
            let at = (o["at"] as? NSNumber)?.doubleValue ?? (o["at"] as? Double) ?? 0
            if at <= 0 { continue }
            items.append((at, (o["title"] as? String) ?? "", (o["body"] as? String) ?? "", (o["sound"] as? Bool) ?? false))
            opens.append(((o["page"] as? NSNumber)?.intValue ?? 0, (o["kh"] as? String) ?? ""))
        }
        c.getPendingNotificationRequests { reqs in
            c.removePendingNotificationRequests(withIdentifiers: reqs.map { $0.identifier }.filter { $0.hasPrefix("lt-pa-") })
            let group = DispatchGroup()
            var n = 0, errs = 0
            let lock = NSLock()
            for (i, it) in items.enumerated() {
                let ct = UNMutableNotificationContent()
                ct.title = it.1
                if !it.2.isEmpty { ct.body = it.2 }
                if it.3 { ct.sound = .default }
                // plain notifications (the owner, Dec 9 2026): the iPhone shows a notification's buttons only on a long press,
                // so «أعِد التذكير» stays with the bell alone
                var ui: [String: Any] = ["again": againMin]
                if i < opens.count && opens[i].0 > 0 { ui["page"] = opens[i].0; ui["kh"] = opens[i].1 }
                ct.userInfo = ui
                let d = Date(timeIntervalSince1970: it.0 / 1000)
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: d)
                let req = UNNotificationRequest(identifier: "lt-pa-\(Int(it.0))-\(i)", content: ct,
                                                trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
                group.enter()
                c.add(req) { err in
                    lock.lock(); if err == nil { n += 1 } else { errs += 1 }; lock.unlock()
                    group.leave()
                }
            }
            group.notify(queue: .main) { call.resolve(["scheduled": n, "errors": errs]) }
        }
    }

    // silencing the phone: events: [{ at, action: "dnd"|"airOn"|"airOff", until }] — kept for the shortcut, and each
    // one's signal (a notification from the app, which the user's automation answers) scheduled; ours marked «lt-ps-»
    @objc func setSilence(_ call: CAPPluginCall) {
        var ev: [[String: Any]] = []
        for v in call.getArray("events") ?? [] {
            guard let o = v as? JSObject else { continue }
            let at = (o["at"] as? NSNumber)?.doubleValue ?? (o["at"] as? Double) ?? 0
            let until = (o["until"] as? NSNumber)?.doubleValue ?? (o["until"] as? Double) ?? 0
            let a = (o["action"] as? String) ?? "dnd"
            if at > 0 { ev.append(["at": at, "action": a, "until": until]) }
        }
        let now = Date().timeIntervalSince1970 * 1000
        // the ones a bell's button set off a moment ago stay; the planned ones are replaced
        let kept = PAStore.silEvents().filter { (($0["manual"] as? Bool) ?? false) && (($0["at"] as? Double) ?? 0) > now - 86400000 }
        PAStore.setSilEvents(kept + ev)
        let c = UNUserNotificationCenter.current()
        c.getPendingNotificationRequests { reqs in
            c.removePendingNotificationRequests(withIdentifiers: reqs.map { $0.identifier }.filter { $0.hasPrefix("lt-ps-") || $0.hasPrefix("lt-pb-") })
            for e in ev {
                PAStore.signal((e["action"] as? String) ?? "dnd", at: e["at"] as? Double, until: (e["until"] as? Double) ?? 0)
            }
            call.resolve(["scheduled": ev.count])
        }
    }

    // a trial: Do Not Disturb (or the airplane mode) now, for the minutes given
    @objc func silenceTest(_ call: CAPPluginCall) {
        let now = Date().timeIntervalSince1970 * 1000
        let secs = call.getInt("seconds").map { Double($0) } ?? Double(call.getInt("minutes") ?? 2) * 60
        let until = now + secs * 1000
        let k = call.getString("kind") ?? "dnd"
        // a single signal, now: a mode on (no end of its own) or off — for the large clock's «تصميت الجوال:»
        if k == "dndOn" || k == "dndOff" || k == "silOn" || k == "silOff" || k == "airOn" || k == "airOff" {
            PAStore.addSilEvent(["at": now, "action": k, "until": now, "manual": true])
            PAStore.signal(k, at: nil, until: now, manual: true)
            call.resolve(); return
        }
        if k == "air" || k == "silent" {
            let on = k == "air" ? "airOn" : "silOn", off = k == "air" ? "airOff" : "silOff"
            PAStore.addSilEvent(["at": now, "action": on, "until": until, "manual": true])
            PAStore.addSilEvent(["at": until, "action": off, "until": until, "manual": true])
            PAStore.signal(on, at: nil, until: until, manual: true)
            PAStore.signal(off, at: until, until: until, manual: true)
        } else {
            PAStore.addSilEvent(["at": now, "action": "dnd", "until": until, "manual": true])
            PAStore.signal("dnd", at: nil, until: until, manual: true)
        }
        call.resolve()
    }

    @objc func clearLog(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: PAStore.logKey)
        call.resolve()
    }
}


// MARK: - CarPlay (Dec 11 2026)
// The car shows standard lists only (Apple's templates, safe while driving): today's wird of each khatma, the 114
// surahs, the reciters; a choice plays at once and the car shows its Now Playing screen. The recitation is played
// here, ayah by ayah, from the reciter's files (the same the page plays) — so it works with the phone locked and the
// app never opened on it. A page heard from its first ayah to its last is kept for the page to mark in its khatma.
final class LTCar: NSObject {
    static let shared = LTCar()
    static let dataKey = "lt_car_data", heardKey = "lt_car_heard", recKey = "lt_car_rec"
    static var onChange: (() -> Void)?
    static func data() -> [String: Any] { (UserDefaults.standard.dictionary(forKey: dataKey)) ?? [:] }
    static func setData(_ d: [String: Any]) {
        UserDefaults.standard.set(d, forKey: dataKey)
        DispatchQueue.main.async { onChange?() }
    }
    static func takeHeard() -> [[String: Any]] {
        let a = (UserDefaults.standard.array(forKey: heardKey) as? [[String: Any]]) ?? []
        UserDefaults.standard.removeObject(forKey: heardKey); return a
    }
    static func addHeard(_ e: [String: Any]) {
        var a = (UserDefaults.standard.array(forKey: heardKey) as? [[String: Any]]) ?? []
        a.append(e); if a.count > 2000 { a.removeFirst(a.count - 2000) }
        UserDefaults.standard.set(a, forKey: heardKey)
    }
    static func text(_ k: String, _ def: String) -> String { ((data()["labels"] as? [String: Any])?[k] as? String) ?? def }
    static func recs() -> [[String: Any]] { (data()["recs"] as? [[String: Any]]) ?? [] }
    static func rec() -> [String: Any]? {
        let all = recs(), id = UserDefaults.standard.string(forKey: recKey) ?? (data()["rec"] as? String) ?? ""
        return all.first(where: { ($0["id"] as? String) == id }) ?? all.first
    }
    static func verses() -> [Int] { (data()["verses"] as? [Any])?.compactMap { ($0 as? NSNumber)?.intValue } ?? [] }
    // the Mushaf's pages: [first surah, first ayah, last surah, last ayah]
    static func pages() -> [[Int]] { (data()["pages"] as? [[Any]])?.map { $0.compactMap { ($0 as? NSNumber)?.intValue } } ?? [] }
    static func names() -> [String] { (data()["names"] as? [String]) ?? [] }

    // the queue: [surah, ayah] in order, what khatma they count for, and the place reached
    var seq: [(Int, Int)] = [], kh = "", i = 0, player: AVPlayer? = nil, endObs: Any? = nil
    var title = "", firstOfPage: [Int: Bool] = [:]

    func url(_ s: Int, _ a: Int) -> URL? {
        guard let r = LTCar.rec(), let t = r["url"] as? String else { return nil }
        let f = { (n: Int) in String(format: "%03d", n) }
        return URL(string: t.replacingOccurrences(of: "{s}", with: f(s)).replacingOccurrences(of: "{a}", with: f(a)))
    }
    func pageOf(_ s: Int, _ a: Int) -> Int {
        let ps = LTCar.pages(), k = s * 1000 + a
        for (i, p) in ps.enumerated() where p.count == 4 && p[2] * 1000 + p[3] >= k { return i + 1 }
        return ps.count
    }
    func playPages(_ pp: [Int], kh: String, title: String) {
        let ps = LTCar.pages(), vs = LTCar.verses(); var q: [(Int, Int)] = []
        for p in pp where p >= 1 && p <= ps.count {
            let r = ps[p - 1]; guard r.count == 4 else { continue }
            var s = r[0], a = r[1]
            while s * 1000 + a <= r[2] * 1000 + r[3] {
                q.append((s, a))
                if s - 1 < vs.count, a < vs[s - 1] { a += 1 } else { s += 1; a = 1 }
                if s > 114 { break }
            }
        }
        start(q, kh: kh, title: title)
    }
    func playSurah(_ s: Int) {
        let vs = LTCar.verses(); guard s >= 1, s <= vs.count else { return }
        start((1...vs[s - 1]).map { (s, $0) }, kh: "", title: LTCar.names().indices.contains(s - 1) ? LTCar.names()[s - 1] : "")
    }
    func start(_ q: [(Int, Int)], kh: String, title: String) {
        guard !q.isEmpty else { return }
        seq = q; self.kh = kh; self.title = title; i = 0
        // a page counts when it was heard from its first ayah: those that begin inside the queue
        firstOfPage = [:]; let ps = LTCar.pages()
        for (s, a) in q { let p = pageOf(s, a); if p <= ps.count, ps[p - 1].count == 4, ps[p - 1][0] == s, ps[p - 1][1] == a { firstOfPage[p] = true } }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try? AVAudioSession.sharedInstance().setActive(true)
        remote(); playAt(0)
    }
    func playAt(_ n: Int) {
        guard n >= 0, n < seq.count, let u = url(seq[n].0, seq[n].1) else { stop(); return }
        i = n
        if let o = endObs { NotificationCenter.default.removeObserver(o); endObs = nil }
        let item = AVPlayerItem(url: u)
        endObs = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in self?.ended() }
        if player == nil { player = AVPlayer() }
        player?.replaceCurrentItem(with: item); player?.play()
        info()
    }
    func ended() {
        let (s, a) = seq[i], ps = LTCar.pages(), p = pageOf(s, a)
        // the page's last ayah heard, and it was begun at its first: the page is heard
        if p <= ps.count, ps[p - 1].count == 4, ps[p - 1][2] == s, ps[p - 1][3] == a, firstOfPage[p] == true {
            LTCar.addHeard(["k": kh, "p": p, "t": Date().timeIntervalSince1970 * 1000])
        }
        if i + 1 < seq.count { playAt(i + 1) } else { stop() }
    }
    func stop() { player?.pause(); MPNowPlayingInfoCenter.default().playbackState = .stopped }
    func info() {
        guard i < seq.count else { return }
        let (s, a) = seq[i], nm = LTCar.names().indices.contains(s - 1) ? LTCar.names()[s - 1] : String(s)
        var d: [String: Any] = [MPMediaItemPropertyTitle: nm + " : " + String(a),
                                MPMediaItemPropertyArtist: (LTCar.rec()?["label"] as? String) ?? "",
                                MPNowPlayingInfoPropertyPlaybackRate: 1.0]
        if !title.isEmpty { d[MPMediaItemPropertyAlbumTitle] = title }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = d
        MPNowPlayingInfoCenter.default().playbackState = .playing
    }
    var remoteOn = false
    func remote() {
        guard !remoteOn else { return }; remoteOn = true
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in self?.player?.play(); MPNowPlayingInfoCenter.default().playbackState = .playing; return .success }
        c.pauseCommand.addTarget { [weak self] _ in self?.player?.pause(); MPNowPlayingInfoCenter.default().playbackState = .paused; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let pl = self?.player else { return .commandFailed }
            if pl.rate > 0 { pl.pause() } else { pl.play() }; return .success }
        // the skip buttons: the ayah after and before
        c.nextTrackCommand.addTarget { [weak self] _ in guard let me = self else { return .commandFailed }; me.playAt(me.i + 1); return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in guard let me = self else { return .commandFailed }; me.playAt(max(0, me.i - 1)); return .success }
    }
}

@objc(LTCarPlayDelegate)
final class LTCarPlayDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    var ic: CPInterfaceController?
    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interfaceController: CPInterfaceController) {
        ic = interfaceController
        interfaceController.setRootTemplate(root(), animated: false, completion: nil)
        LTCar.onChange = { [weak self] in
            guard let me = self, let ic = me.ic else { return }
            ic.setRootTemplate(me.root(), animated: false, completion: nil)
        }
    }
    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnectInterfaceController interfaceController: CPInterfaceController) {
        ic = nil; LTCar.onChange = nil
    }
    func nowPlaying() {
        guard let ic = ic else { return }
        if ic.topTemplate !== CPNowPlayingTemplate.shared { ic.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil) }
    }
    func root() -> CPListTemplate {
        let d = LTCar.data()
        var sections: [CPListSection] = []
        // today's wird of each khatma not yet read or heard
        let wird = (d["wird"] as? [[String: Any]]) ?? []
        let wItems: [CPListItem] = wird.map { w in
            let t = (w["title"] as? String) ?? "", sub = w["detail"] as? String
            let it = CPListItem(text: t, detailText: sub)
            it.handler = { [weak self] _, done in
                let pp = (w["pages"] as? [Any])?.compactMap { ($0 as? NSNumber)?.intValue } ?? []
                LTCar.shared.playPages(pp, kh: (w["id"] as? String) ?? "", title: t)
                self?.nowPlaying(); done()
            }
            return it
        }
        if !wItems.isEmpty { sections.append(CPListSection(items: wItems, header: LTCar.text("wird", "ورد اليوم"), sectionIndexTitle: nil)) }
        let sur = CPListItem(text: LTCar.text("surahs", "السور"), detailText: nil)
        sur.accessoryType = .disclosureIndicator
        sur.handler = { [weak self] _, done in self?.surahs(); done() }
        let rc = CPListItem(text: LTCar.text("reciter", "القارئ"), detailText: (LTCar.rec()?["label"] as? String))
        rc.accessoryType = .disclosureIndicator
        rc.handler = { [weak self] _, done in self?.reciters(); done() }
        sections.append(CPListSection(items: [sur, rc]))
        let t = CPListTemplate(title: LTCar.text("title", "مصحف العهد"), sections: sections)
        return t
    }
    func surahs() {
        let nm = LTCar.names()
        let items: [CPListItem] = nm.enumerated().map { (i, n) in
            let it = CPListItem(text: String(i + 1) + ". " + n, detailText: nil)
            it.handler = { [weak self] _, done in LTCar.shared.playSurah(i + 1); self?.nowPlaying(); done() }
            return it
        }
        ic?.pushTemplate(CPListTemplate(title: LTCar.text("surahs", "السور"), sections: [CPListSection(items: items)]), animated: true, completion: nil)
    }
    func reciters() {
        let cur = (LTCar.rec()?["id"] as? String) ?? ""
        let items: [CPListItem] = LTCar.recs().map { r in
            let id = (r["id"] as? String) ?? ""
            let it = CPListItem(text: (r["label"] as? String) ?? id, detailText: nil)
            it.isPlaying = id == cur
            it.handler = { [weak self] _, done in
                UserDefaults.standard.set(id, forKey: LTCar.recKey)
                if let me = self, let ic = me.ic { ic.popTemplate(animated: true, completion: nil); ic.setRootTemplate(me.root(), animated: false, completion: nil) }
                done()
            }
            return it
        }
        ic?.pushTemplate(CPListTemplate(title: LTCar.text("reciter", "القارئ"), sections: [CPListSection(items: items)]), animated: true, completion: nil)
    }
}


// MARK: - «مواعيدي ومهامي» in the phone's Calendar and Reminders (Dec 17 2026)
final class LTCal {
    static let store = EKEventStore()
    static let calKey = "lt_cal_id", remKey = "lt_rem_id"
    struct Fail: LocalizedError { let errorDescription: String? }

    // 0 not asked, 1 restricted, 2 denied, 3 full, 4 write-only (iOS 17)
    static func authName(_ t: EKEntityType) -> String {
        switch EKEventStore.authorizationStatus(for: t).rawValue {
        case 0: return "notDetermined"
        case 1: return "restricted"
        case 2: return "denied"
        case 3: return "full"
        case 4: return "writeOnly"
        default: return "unknown"
        }
    }
    // the calendar first, then the reminders: one question at a time
    static func request(_ done: @escaping (Bool, Bool) -> Void) {
        let rem = { (ev: Bool) in
            if #available(iOS 17.0, *) { store.requestFullAccessToReminders { ok, _ in DispatchQueue.main.async { done(ev, ok) } } }
            else { store.requestAccess(to: .reminder) { ok, _ in DispatchQueue.main.async { done(ev, ok) } } }
        }
        if #available(iOS 17.0, *) { store.requestFullAccessToEvents { ok, _ in rem(ok) } }
        else { store.requestAccess(to: .event) { ok, _ in rem(ok) } }
    }
    static func full(_ t: EKEntityType) -> Bool { EKEventStore.authorizationStatus(for: t).rawValue == 3 }

    // the app's own calendar (or list): kept by its identifier, found by its name, else made — in iCloud where there is
    // one, so it is kept and follows the reader to his other devices
    static func own(_ t: EKEntityType, name: String) -> EKCalendar? {
        guard full(t) else { return nil }
        let key = t == .event ? calKey : remKey
        if let id = UserDefaults.standard.string(forKey: key), let c = store.calendar(withIdentifier: id) {
            if c.title != name { c.title = name; try? store.saveCalendar(c, commit: true) }
            return c
        }
        if let c = store.calendars(for: t).first(where: { $0.title == name && $0.allowsContentModifications }) {
            UserDefaults.standard.set(c.calendarIdentifier, forKey: key); return c
        }
        let def = t == .event ? store.defaultCalendarForNewEvents : store.defaultCalendarForNewReminders()
        var tries: [EKSource] = []
        if let s = store.sources.first(where: { $0.sourceType == .calDAV && $0.title.lowercased().contains("icloud") }) { tries.append(s) }
        if let s = def?.source, !tries.contains(s) { tries.append(s) }
        if let s = store.sources.first(where: { $0.sourceType == .local }), !tries.contains(s) { tries.append(s) }
        for src in tries {
            let c = EKCalendar(for: t, eventStore: store)
            c.title = name; c.source = src
            c.cgColor = UIColor(red: 0.12, green: 0.37, blue: 0.36, alpha: 1).cgColor
            if (try? store.saveCalendar(c, commit: true)) != nil {
                UserDefaults.standard.set(c.calendarIdentifier, forKey: key); return c
            }
        }
        return nil
    }

    static func rpName(_ r: EKRecurrenceRule?) -> String {
        guard let r = r, r.interval == 1 else { return "" }
        switch r.frequency { case .daily: return "d"; case .weekly: return "w"; case .monthly: return "m"; case .yearly: return "y"; @unknown default: return "" }
    }
    static func rule(_ rp: String) -> [EKRecurrenceRule]? {
        let f: EKRecurrenceFrequency
        switch rp { case "d": f = .daily; case "w": f = .weekly; case "m": f = .monthly; case "y": f = .yearly; default: return nil }
        return [EKRecurrenceRule(recurrenceWith: f, interval: 1, end: nil)]
    }
    static func ymd(_ d: Date) -> String { let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f.string(from: d) }

    // what is in the app's calendar (a month back, a year ahead; a repeating one once, at its first time) and list
    static func list(name: String, done: @escaping ([[String: Any]]) -> Void) {
        var out: [[String: Any]] = []
        if let c = own(.event, name: name) {
            let now = Date(), pred = store.predicateForEvents(withStart: now.addingTimeInterval(-31 * 86400), end: now.addingTimeInterval(400 * 86400), calendars: [c])
            var seen = Set<String>()
            for e in store.events(matching: pred).sorted(by: { $0.startDate < $1.startDate }) {
                let id = e.calendarItemIdentifier
                if seen.contains(id) { continue }
                seen.insert(id)
                var o: [String: Any] = ["id": id, "k": "ap", "ti": e.title ?? "", "at": e.startDate.timeIntervalSince1970 * 1000,
                                        "allDay": e.isAllDay, "rp": rpName(e.recurrenceRules?.first)]
                if let a = e.alarms?.first { o["alarm"] = max(0, Int((-a.relativeOffset / 60).rounded())) }
                out.append(o)
            }
        }
        guard let r = own(.reminder, name: name) else { done(out); return }
        store.fetchReminders(matching: store.predicateForReminders(in: [r])) { rs in
            let cal = Calendar(identifier: .gregorian)
            for x in rs ?? [] {
                if x.isCompleted, let cd = x.completionDate, cd.timeIntervalSinceNow < -7 * 86400 { continue }
                var o: [String: Any] = ["id": x.calendarItemIdentifier, "k": "tk", "ti": x.title ?? "",
                                        "done": x.isCompleted ? ((x.completionDate ?? Date()).timeIntervalSince1970 * 1000) : 0,
                                        "rp": rpName(x.recurrenceRules?.first), "c": (x.creationDate ?? Date()).timeIntervalSince1970 * 1000]
                if let dc = x.dueDateComponents, let d = cal.date(from: DateComponents(year: dc.year, month: dc.month, day: dc.day, hour: 12)) { o["d"] = ymd(d) }
                if let a = x.alarms?.first, let ad = a.absoluteDate { let hm = cal.dateComponents([.hour, .minute], from: ad); o["rt"] = String(format: "%02d:%02d", hm.hour ?? 8, hm.minute ?? 0) }
                out.append(o)
            }
            DispatchQueue.main.async { done(out) }
        }
    }

    // an item saved: an appointment in the calendar (its time, half an hour; the reminder of a notification as the
    // calendar's own alert), a task in the list (its day; its reminder at its hour)
    static func save(_ o: JSObject, name: String) throws -> String {
        let k = (o["k"] as? String) ?? "ap", ti = (o["ti"] as? String) ?? ""
        let id = (o["id"] as? String) ?? "", rk = (o["rk"] as? String) ?? "none", rp = (o["rp"] as? String) ?? ""
        if k == "ap" {
            guard let c = own(.event, name: name) else { throw Fail(errorDescription: "no calendar") }
            let e = (id.isEmpty ? nil : store.calendarItem(withIdentifier: id) as? EKEvent) ?? EKEvent(eventStore: store)
            if e.calendar == nil { e.calendar = c }
            let at = ((o["at"] as? NSNumber)?.doubleValue ?? 0) / 1000
            e.title = ti; e.isAllDay = false
            e.startDate = Date(timeIntervalSince1970: at); e.endDate = e.startDate.addingTimeInterval(30 * 60)
            let rb = (o["rb"] as? NSNumber)?.doubleValue ?? 0
            e.alarms = rk == "note" ? [EKAlarm(relativeOffset: -rb * 60)] : nil
            e.recurrenceRules = rule(rp)
            try store.save(e, span: .futureEvents, commit: true)
            return e.calendarItemIdentifier
        }
        guard let l = own(.reminder, name: name) else { throw Fail(errorDescription: "no list") }
        let r = (id.isEmpty ? nil : store.calendarItem(withIdentifier: id) as? EKReminder) ?? EKReminder(eventStore: store)
        if r.calendar == nil { r.calendar = l }
        r.title = ti
        let cal = Calendar(identifier: .gregorian)
        if let d = o["d"] as? String, d.count == 10 {
            let p = d.split(separator: "-").compactMap { Int($0) }
            r.dueDateComponents = DateComponents(calendar: cal, year: p[0], month: p[1], day: p[2])
            if rk == "note" {
                let t = ((o["rt"] as? String) ?? "08:00").split(separator: ":").compactMap { Int($0) }
                if let ad = cal.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: t.first ?? 8, minute: t.count > 1 ? t[1] : 0)) { r.alarms = [EKAlarm(absoluteDate: ad)] }
            } else { r.alarms = nil }
            r.recurrenceRules = rule(rp)
        } else { r.dueDateComponents = nil; r.alarms = nil; r.recurrenceRules = nil }
        let done = ((o["done"] as? NSNumber)?.doubleValue ?? 0) > 0
        r.isCompleted = done
        try store.save(r, commit: true)
        return r.calendarItemIdentifier
    }
    static func remove(_ id: String) {
        guard !id.isEmpty, let it = store.calendarItem(withIdentifier: id) else { return }
        if let e = it as? EKEvent { try? store.remove(e, span: .futureEvents, commit: true) }
        else if let r = it as? EKReminder { try? store.remove(r, commit: true) }
    }
    // back to the phone alone, and the reader wants them gone from the calendar: the app's calendar and list removed
    static func dropAll(name: String) {
        for (t, key) in [(EKEntityType.event, calKey), (EKEntityType.reminder, remKey)] {
            if full(t), let c = own(t, name: name) { try? store.removeCalendar(c, commit: true) }
            UserDefaults.standard.removeObject(forKey: key)
        }
    }
}


// Sign in with Apple: one request at a time; the call is answered with the token, the email and the name (Apple gives
// the name only the first time a person signs in to the app)
final class LTApple: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    static let shared = LTApple()
    private var call: CAPPluginCall?
    private weak var anchor: UIWindow?
    func start(_ c: CAPPluginCall, nonce: String, anchor w: UIWindow?) {
        call?.reject("replaced"); call = c; anchor = w
        let req = ASAuthorizationAppleIDProvider().createRequest()
        req.requestedScopes = [.fullName, .email]
        let h = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
        req.nonce = h
        let ctl = ASAuthorizationController(authorizationRequests: [req])
        ctl.delegate = self; ctl.presentationContextProvider = self
        ctl.performRequests()
    }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let w = anchor { return w }
        return UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization auth: ASAuthorization) {
        guard let c = call else { return }; call = nil
        guard let cred = auth.credential as? ASAuthorizationAppleIDCredential, let td = cred.identityToken,
              let tok = String(data: td, encoding: .utf8) else { c.reject("no-token"); return }
        let n = [cred.fullName?.givenName, cred.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
        c.resolve(["token": tok, "email": cred.email ?? "", "name": n])
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let c = call else { return }; call = nil
        let code = (error as? ASAuthorizationError)?.code
        c.reject(code == .canceled ? "canceled" : "failed: \(error.localizedDescription)")
    }
}
