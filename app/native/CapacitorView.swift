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
    // the signal Shortcuts listens for: a notification from the app (silent, but for the end of the airplane mode)
    static func signal(_ action: String, at: Double?, until: Double, manual: Bool = false) {
        let ct = UNMutableNotificationContent()
        let f = DateFormatter(); f.locale = Locale(identifier: "ar"); f.dateFormat = "h:mm"
        let u = f.string(from: Date(timeIntervalSince1970: until / 1000))
        switch action {
        case "airOn": ct.title = "وضع الطيران حتى " + u
        case "airOff": ct.title = "انتهى وضع الطيران"
        case "silOn": ct.title = "الصامت حتى " + u
        case "silOff": ct.title = "انتهى الصامت"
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
    static let description = IntentDescription("من مصحف العهد: ماذا يُفعل بالجوال الآن — تصميت، أو تشغيل وضع الطيران أو الصامت، أو إطفاؤهما، أو لا شيء.")
    static let openAppWhenRun: Bool = false
    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let a = (PAStore.silNow()?["action"] as? String) ?? ""
        // the shortcut is there and runs: the app stops asking for it (the owner, Dec 9 2026)
        UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: "lt_sc_seen")
        if a == "airOff" || a == "silOff" { PAStore.endAnswered() }
        // it turned the airplane mode or the silent mode on: now, and only now, the end has a backup
        if a == "airOn" || a == "silOn", let e = PAStore.silNow(), let u = e["until"] as? Double, u > Date().timeIntervalSince1970 * 1000 {
            PAStore.backup(a == "airOn" ? "airOff" : "silOff", at: u, manual: (e["manual"] as? Bool) ?? false)
        }
        let r = a == "dnd" ? "تصميت" : a == "airOn" ? "تشغيل وضع الطيران" : a == "airOff" ? "إطفاء وضع الطيران" : a == "silOn" ? "تشغيل الصامت" : a == "silOff" ? "إطفاء الصامت" : "لا شيء"
        return .result(value: r)
    }
}

struct PASilenceUntilIntent: AppIntent {
    static let title: LocalizedStringResource = "وقت انتهاء التصميت"
    static let description = IntentDescription("من مصحف العهد: الوقت الذي يعود فيه الجوال إلى وضعه.")
    static let openAppWhenRun: Bool = false
    func perform() async throws -> some IntentResult & ReturnsValue<Date> {
        let u = (PAStore.silNow()?["until"] as? Double) ?? (Date().timeIntervalSince1970 + 25 * 60) * 1000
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
        CAPPluginMethod(name: "dhikrStop", returnType: CAPPluginReturnPromise)
    ]

    // عدّاد الأذكار (the owner, Dec 11 2026): the phone's own speech recognition (Apple, Arabic, on the phone when it can),
    // heard without end — each stretch is sent to the page as text («dhikr» events), which counts the phrases in it.
    // A recognition runs a minute at most, so it is begun again every 50 seconds (and after any end), the microphone kept.
    var dzRec: SFSpeechRecognizer? = nil, dzEng: AVAudioEngine? = nil, dzReq: SFSpeechAudioBufferRecognitionRequest? = nil
    var dzTask: SFSpeechRecognitionTask? = nil, dzOn = false, dzGen = 0, dzTimer: Timer? = nil
    @objc func dhikrStart(_ call: CAPPluginCall) {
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
        if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        if #available(iOS 16.0, *) { req.addsPunctuation = false }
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
