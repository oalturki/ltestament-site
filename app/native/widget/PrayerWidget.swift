// مواقيت الصلاة — the widget of «مصحف العهد» (home screen and lock screen).
// It works out the times itself (adhan-swift, Umm al-Qura, Isha 120 minutes after Maghrib in Ramadan — the same rule as
// js/prayer-alarm.js), so it needs neither the app open nor the network. The place is chosen in the widget's own
// settings (long press → «تعديل الأداة»): «موقعي» (the phone's location, when the app has been allowed it) or a city.
// The sunrise is listed and counted as the next time after Fajr (those who sit after Fajr until it rises).

import WidgetKit
import SwiftUI
import AppIntents
import CoreLocation

// MARK: - the place

enum PWCity: String, AppEnum {
    case here, makkah, madinah, riyadh, jeddah, dammam, khobar, taif, buraydah, hail, tabuk, abha, jazan, najran, ahsa

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "المدينة"
    static var caseDisplayRepresentations: [PWCity: DisplayRepresentation] = [
        .here: "موقعي", .makkah: "مكة المكرمة", .madinah: "المدينة المنورة", .riyadh: "الرياض", .jeddah: "جدة",
        .dammam: "الدمام", .khobar: "الخبر", .taif: "الطائف", .buraydah: "بريدة", .hail: "حائل", .tabuk: "تبوك",
        .abha: "أبها", .jazan: "جازان", .najran: "نجران", .ahsa: "الأحساء",
    ]
    var name: String {
        switch self {
        case .here: return "موقعي"
        case .makkah: return "مكة المكرمة"
        case .madinah: return "المدينة المنورة"
        case .riyadh: return "الرياض"
        case .jeddah: return "جدة"
        case .dammam: return "الدمام"
        case .khobar: return "الخبر"
        case .taif: return "الطائف"
        case .buraydah: return "بريدة"
        case .hail: return "حائل"
        case .tabuk: return "تبوك"
        case .abha: return "أبها"
        case .jazan: return "جازان"
        case .najran: return "نجران"
        case .ahsa: return "الأحساء"
        }
    }
    var coords: (Double, Double)? {
        switch self {
        case .here: return nil
        case .makkah: return (21.4225, 39.8262)
        case .madinah: return (24.4672, 39.6111)
        case .riyadh: return (24.7136, 46.6753)
        case .jeddah: return (21.4858, 39.1925)
        case .dammam: return (26.4207, 50.0888)
        case .khobar: return (26.2172, 50.1971)
        case .taif: return (21.2703, 40.4158)
        case .buraydah: return (26.3592, 43.9818)
        case .hail: return (27.5114, 41.7208)
        case .tabuk: return (28.3838, 36.5550)
        case .abha: return (18.2164, 42.5053)
        case .jazan: return (16.8892, 42.5511)
        case .najran: return (17.5656, 44.2289)
        case .ahsa: return (25.3833, 49.5860)
        }
    }
}

struct PWConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "مواقيت الصلاة"
    static var description = IntentDescription("الصلاة القادمة والوقت المتبقي عليها.")
    @Parameter(title: "المكان", default: .here) var city: PWCity
}

// MARK: - the times

struct PWTime: Identifiable { let id: String; let name: String; let at: Date; let isSunrise: Bool }

enum PWCalc {
    static let defaults = UserDefaults.standard
    // where we are: the chosen city, or the phone's last known location (kept, for when it is not to be had), or Makkah
    static func place(_ c: PWCity) -> (lat: Double, lng: Double, label: String) {
        if let k = c.coords { return (k.0, k.1, c.name) }
        if let l = CLLocationManager().location {
            defaults.set(l.coordinate.latitude, forKey: "pw_lat"); defaults.set(l.coordinate.longitude, forKey: "pw_lng")
            return (l.coordinate.latitude, l.coordinate.longitude, "موقعي")
        }
        if defaults.object(forKey: "pw_lat") != nil { return (defaults.double(forKey: "pw_lat"), defaults.double(forKey: "pw_lng"), "موقعي") }
        return (21.4225, 39.8262, "مكة المكرمة")
    }
    static func ramadan(_ d: Date) -> Bool { Calendar(identifier: .islamicUmmAlQura).component(.month, from: d) == 9 }
    static func day(_ d: Date, _ lat: Double, _ lng: Double) -> [PWTime] {
        var p = CalculationMethod.ummAlQura.params
        if ramadan(d) { p.ishaInterval = 120 }
        let dc = Calendar.current.dateComponents([.year, .month, .day], from: d)
        guard let t = PrayerTimes(coordinates: Coordinates(latitude: lat, longitude: lng), date: dc, calculationParameters: p) else { return [] }
        let friday = Calendar.current.component(.weekday, from: d) == 6
        let k = "\(dc.year!)-\(dc.month!)-\(dc.day!)"
        return [PWTime(id: k + "f", name: "الفجر", at: t.fajr, isSunrise: false),
                PWTime(id: k + "s", name: "الشروق", at: t.sunrise, isSunrise: true),
                PWTime(id: k + "d", name: friday ? "الجمعة" : "الظهر", at: t.dhuhr, isSunrise: false),
                PWTime(id: k + "a", name: "العصر", at: t.asr, isSunrise: false),
                PWTime(id: k + "m", name: "المغرب", at: t.maghrib, isSunrise: false),
                PWTime(id: k + "i", name: "العشاء", at: t.isha, isSunrise: false)]
    }
    static let clock: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "ar"); f.dateFormat = "h:mm"; return f }()
}

// MARK: - the timeline: one entry now and one at each time of today and tomorrow, so «the next» moves on by itself

struct PWEntry: TimelineEntry {
    let date: Date
    let today: [PWTime]      // the six times of the day shown
    let next: PWTime?
    let place: String
}

struct PWProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> PWEntry { entry(at: Date(), .makkah) }
    func snapshot(for configuration: PWConfig, in context: Context) async -> PWEntry { entry(at: Date(), configuration.city) }
    func timeline(for configuration: PWConfig, in context: Context) async -> Timeline<PWEntry> {
        let now = Date()
        var es = [entry(at: now, configuration.city)]
        let pl = PWCalc.place(configuration.city)
        let cal = Calendar.current
        let days = [now, cal.date(byAdding: .day, value: 1, to: now)!]
        for t in days.flatMap({ PWCalc.day($0, pl.lat, pl.lng) }) where t.at > now {
            es.append(entry(at: t.at.addingTimeInterval(1), configuration.city))
        }
        let nextMidnight = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: now)!)
        es.append(entry(at: nextMidnight.addingTimeInterval(5), configuration.city))
        es.sort { $0.date < $1.date }
        return Timeline(entries: es, policy: .atEnd)
    }
    func entry(at d: Date, _ c: PWCity) -> PWEntry {
        let pl = PWCalc.place(c)
        let cal = Calendar.current
        let today = PWCalc.day(d, pl.lat, pl.lng)
        let tomorrow = PWCalc.day(cal.date(byAdding: .day, value: 1, to: d)!, pl.lat, pl.lng)
        let next = (today + tomorrow).first { $0.at > d }
        // after Isha the list turns to tomorrow's
        let shown = (today.last.map { d > $0.at } ?? false) ? tomorrow : today
        return PWEntry(date: d, today: shown, next: next, place: pl.label)
    }
}

// MARK: - the looks

let pwGold = Color(red: 0.72, green: 0.54, blue: 0.18)
let pwInk = Color(red: 0.11, green: 0.16, blue: 0.23)
let pwCream = Color(red: 0.97, green: 0.945, blue: 0.89)

struct PWSmall: View {
    let e: PWEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("القادمة").font(.caption2).foregroundStyle(pwGold)
            if let n = e.next {
                Text(n.name).font(.title2.bold()).foregroundStyle(pwInk)
                Text(PWCalc.clock.string(from: n.at)).font(.title3.weight(.semibold)).foregroundStyle(pwInk)
                Spacer(minLength: 0)
                Text(timerInterval: e.date...max(e.date, n.at), countsDown: true)
                    .font(.headline.monospacedDigit()).foregroundStyle(pwGold).multilineTextAlignment(.leading)
            }
            Text(e.place).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct PWMedium: View {
    let e: PWEntry
    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text("القادمة").font(.caption2).foregroundStyle(pwGold)
                if let n = e.next {
                    Text(n.name).font(.title3.bold()).foregroundStyle(pwInk)
                    Text(timerInterval: e.date...max(e.date, n.at), countsDown: true)
                        .font(.subheadline.monospacedDigit().weight(.semibold)).foregroundStyle(pwGold)
                }
                Spacer(minLength: 0)
                Text(e.place).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
            .frame(width: 92, alignment: .leading)
            VStack(spacing: 2) {
                ForEach(e.today) { t in
                    let on = t.id == e.next?.id
                    HStack {
                        Text(t.name).font(.footnote.weight(on ? .bold : .regular))
                        Spacer()
                        Text(PWCalc.clock.string(from: t.at)).font(.footnote.monospacedDigit().weight(on ? .bold : .regular))
                    }
                    .foregroundStyle(on ? pwInk : (t.isSunrise ? Color.secondary : pwInk.opacity(0.85)))
                    .padding(.horizontal, 7).padding(.vertical, 1.5)
                    .background(RoundedRectangle(cornerRadius: 6).fill(on ? pwGold.opacity(0.28) : Color.clear))
                }
            }
        }
    }
}

struct PWLockRect: View {
    let e: PWEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let n = e.next {
                Text("\(n.name) \(PWCalc.clock.string(from: n.at))").font(.headline)
                Text(timerInterval: e.date...max(e.date, n.at), countsDown: true).font(.body.monospacedDigit())
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct PWView: View {
    @Environment(\.widgetFamily) var family
    let e: PWEntry
    var body: some View {
        Group {
            switch family {
            case .systemMedium: PWMedium(e: e)
            case .accessoryRectangular: PWLockRect(e: e)
            case .accessoryInline:
                if let n = e.next { Text("\(n.name) \(PWCalc.clock.string(from: n.at))") } else { Text("مواقيت الصلاة") }
            default: PWSmall(e: e)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .containerBackground(for: .widget) {
            if family == .systemSmall || family == .systemMedium { pwCream } else { Color.clear }
        }
    }
}

struct PrayerTimesWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "lt.prayer", intent: PWConfig.self, provider: PWProvider()) { e in PWView(e: e) }
            .configurationDisplayName("مواقيت الصلاة")
            .description("الصلاة القادمة والوقت المتبقي عليها، والشروق.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct LTWidgets: WidgetBundle {
    var body: some Widget { PrayerTimesWidget() }
}
