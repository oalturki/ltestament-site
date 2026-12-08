// The app's shell view (replaces the template's CapacitorView.swift at build time; see .github/workflows/app-ios*.yml).
// Besides showing the site, it registers the app's own plugin: PrayerAlarm — «تنبيه الصلاة», a real alarm (AlarmKit,
// iOS 26+) at the adhan asking the reader to silence his phone, again a few minutes later unless he taps «صمّتُّه».
// The site (js/prayer-alarm.js) reckons the prayer times and hands the alarms over; this side schedules them, and on
// «صمّتُّه» cancels the rest of that prayer's reminders. Each tap is logged with the alarm's time, for the trial.
import SwiftUI
import Capacitor
import UserNotifications
#if canImport(AlarmKit)
import AlarmKit
import AppIntents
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
    static func schedule(at: Double, title: String, group: String, prayer: String, stop: String, again: Double) async throws -> String {
        let u = UUID()
        let back = stop != "إيقاف" && stop != "صمّتُّه"
        let stopB = AlarmButton(text: LocalizedStringResource(String.LocalizationValue(stop)), textColor: .white,
                                systemImageName: back ? "bell.fill" : "stop.fill")
        let againB = AlarmButton(text: "أعِد التذكير", textColor: .white, systemImageName: "arrow.clockwise")
        let alert = AlarmPresentation.Alert(title: LocalizedStringResource(String.LocalizationValue(title)),
                                            stopButton: stopB, secondaryButton: againB, secondaryButtonBehavior: .custom)
        let attrs = AlarmAttributes<PAMeta>(presentation: AlarmPresentation(alert: alert), metadata: PAMeta(group: group),
                                            tintColor: Color(red: 0.54, green: 0.42, blue: 0.12))
        let conf = AlarmManager.AlarmConfiguration<PAMeta>(
            schedule: .fixed(Date(timeIntervalSince1970: at / 1000)), attributes: attrs,
            stopIntent: PAStopIntent(alarmID: u.uuidString), secondaryIntent: PALaterIntent(alarmID: u.uuidString))
        _ = try await AlarmManager.shared.schedule(id: u, configuration: conf)
        var map = PAStore.map()
        map[u.uuidString] = ["at": at, "group": group, "prayer": prayer, "title": title, "stop": stop, "again": again]
        PAStore.setMap(map)
        return u.uuidString
    }
}

// «صمّتُّه»: this alarm stops, and the reminders still to come for the same prayer are cancelled
@available(iOS 26.0, *)
struct PAStopIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "إيقاف"
    static let openAppWhenRun: Bool = false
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
                                       prayer: (v["prayer"] as? String) ?? "", stop: (v["stop"] as? String) ?? "إيقاف", again: mins)
        return .result()
    }
}
#endif

@objc(PrayerAlarmPlugin)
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
        CAPPluginMethod(name: "scheduleNotes", returnType: CAPPluginReturnPromise)
    ]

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
            var items: [(Double, String, String, String, String, Double)] = []
            for v in call.getArray("alarms") ?? [] {
                guard let o = v as? JSObject else { continue }
                let at = (o["at"] as? NSNumber)?.doubleValue ?? (o["at"] as? Double) ?? 0
                if at <= 0 { continue }
                items.append((at, (o["title"] as? String) ?? "حان وقت الصلاة", (o["group"] as? String) ?? "",
                              (o["prayer"] as? String) ?? "", (o["stop"] as? String) ?? "إيقاف",
                              (o["again"] as? NSNumber)?.doubleValue ?? (o["again"] as? Double) ?? 5))
            }
            Task {
                let m = AlarmManager.shared
                if !append {
                    for (id, _) in PAStore.map() { if let u = UUID(uuidString: id) { try? m.cancel(id: u) } }
                    PAStore.setMap([:])
                }
                var n = 0, errs = 0
                var first = ""
                for it in items {
                    do {
                        _ = try await PABell.schedule(at: it.0, title: it.1, group: it.2, prayer: it.3, stop: it.4, again: it.5)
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
        for v in call.getArray("notes") ?? [] {
            guard let o = v as? JSObject else { continue }
            let at = (o["at"] as? NSNumber)?.doubleValue ?? (o["at"] as? Double) ?? 0
            if at <= 0 { continue }
            items.append((at, (o["title"] as? String) ?? "", (o["body"] as? String) ?? "", (o["sound"] as? Bool) ?? false))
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

    @objc func clearLog(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: PAStore.logKey)
        call.resolve()
    }
}
