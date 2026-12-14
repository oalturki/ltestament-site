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

// the ways of reckoning, as in «منبّه الصلاة» (js/prayer-alarm.js, METHODS); «تلقائي»: Umm al-Qura in the Kingdom, else
// the country's way by the phone's time zone, else the Muslim World League
enum PWMethod: String, AppEnum {
    case auto, ummalqura, mwl, egypt, karachi, isna, moon, dubai, kuwait, qatar, algeria, tunisia, singapore, malaysia, indonesia, turkey, tehran
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "طريقة الحساب"
    static var caseDisplayRepresentations: [PWMethod: DisplayRepresentation] = [
        .auto: "تلقائي", .ummalqura: "أم القرى (السعودية)", .mwl: "رابطة العالم الإسلامي", .egypt: "الهيئة المصرية العامة للمساحة",
        .karachi: "جامعة العلوم الإسلامية بكراتشي", .isna: "الجمعية الإسلامية لأمريكا الشمالية", .moon: "لجنة رؤية الهلال",
        .dubai: "هيئة الشؤون الإسلامية (الإمارات)", .kuwait: "الكويت", .qatar: "قطر", .algeria: "الجزائر", .tunisia: "تونس",
        .singapore: "سنغافورة", .malaysia: "ماليزيا", .indonesia: "إندونيسيا", .turkey: "تركيا", .tehran: "طهران",
    ]
    static let tz: [String: PWMethod] = ["Africa/Cairo": .egypt, "Asia/Karachi": .karachi, "Asia/Dubai": .dubai, "Asia/Muscat": .dubai,
        "Asia/Kuwait": .kuwait, "Asia/Qatar": .qatar, "Asia/Bahrain": .qatar, "Africa/Algiers": .algeria, "Africa/Tunis": .tunisia,
        "Asia/Singapore": .singapore, "Asia/Kuala_Lumpur": .malaysia, "Asia/Jakarta": .indonesia, "Europe/Istanbul": .turkey,
        "Asia/Tehran": .tehran, "Asia/Riyadh": .ummalqura]
    func resolved(_ lat: Double, _ lng: Double) -> PWMethod {
        if self != .auto { return self }
        if lat > 16 && lat < 32.3 && lng > 34.4 && lng < 55.7 { return .ummalqura }
        let id = TimeZone.current.identifier
        return PWMethod.tz[id] ?? (id.hasPrefix("America/") ? .isna : .mwl)
    }
    var params: CalculationParameters {
        switch self {
        case .ummalqura, .auto: return CalculationMethod.ummAlQura.params
        case .mwl: return CalculationMethod.muslimWorldLeague.params
        case .egypt: return CalculationMethod.egyptian.params
        case .karachi: return CalculationMethod.karachi.params
        case .isna: return CalculationMethod.northAmerica.params
        case .moon: return CalculationMethod.moonsightingCommittee.params
        case .dubai: return CalculationMethod.dubai.params
        case .kuwait: return CalculationMethod.kuwait.params
        case .qatar: return CalculationMethod.qatar.params
        case .singapore: return CalculationMethod.singapore.params
        case .turkey: return CalculationMethod.turkey.params
        case .tehran: return CalculationMethod.tehran.params
        case .algeria: return CalculationParameters(fajrAngle: 18, ishaAngle: 17)
        case .tunisia: return CalculationParameters(fajrAngle: 18, ishaAngle: 18)
        case .malaysia, .indonesia: return CalculationParameters(fajrAngle: 20, ishaAngle: 18)
        }
    }
}

// the digits: as the phone shows them, or «عربية» 123, or «هندية» ١٢٣ (the owner's names, Dec 9 2026) — as in the app's «الأرقام»
enum PWDigits: String, AppEnum {
    case device, ar, en
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "الأرقام"
    static var caseDisplayRepresentations: [PWDigits: DisplayRepresentation] = [.device: "مثل الجهاز", .en: "عربية 123", .ar: "هندية ١٢٣"]
    var locale: Locale {
        switch self {
        case .device: return Locale.current
        case .ar: return Locale(identifier: "ar_SA@numbers=arab")
        case .en: return Locale(identifier: "en_US_POSIX")
        }
    }
}

struct PWConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "مواقيت الصلاة"
    static var description = IntentDescription("الصلاة القادمة والوقت المتبقي عليها.")
    @Parameter(title: "المكان", default: .here) var city: PWCity
    @Parameter(title: "طريقة الحساب", default: .auto) var method: PWMethod
    @Parameter(title: "الأرقام", default: .device) var digits: PWDigits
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
    // «موقعي» shown by its name (the owner, Dec 10 2026): the city the phone is in, in Arabic, kept for when it cannot be asked
    static func named(_ lat: Double, _ lng: Double) async -> String? {
        let key = String(format: "pw_name_%.2f_%.2f", lat, lng)
        if let n = defaults.string(forKey: key) { return n }
        guard let pm = try? await CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: lat, longitude: lng), preferredLocale: Locale(identifier: "ar")).first,
              let n = pm.locality ?? pm.subAdministrativeArea ?? pm.administrativeArea else { return defaults.string(forKey: "pw_name_last") }
        defaults.set(n, forKey: key); defaults.set(n, forKey: "pw_name_last")
        return n
    }
    static func ramadan(_ d: Date) -> Bool { Calendar(identifier: .islamicUmmAlQura).component(.month, from: d) == 9 }
    static func day(_ d: Date, _ lat: Double, _ lng: Double, _ method: PWMethod = .auto) -> [PWTime] {
        let m = method.resolved(lat, lng)
        var p = m.params
        if m == .ummalqura && ramadan(d) { p.ishaInterval = 120 }
        p.rounding = .none
        let dc = Calendar.current.dateComponents([.year, .month, .day], from: d)
        guard let t = PrayerTimes(coordinates: Coordinates(latitude: lat, longitude: lng), date: dc, calculationParameters: p) else { return [] }
        let friday = Calendar.current.component(.weekday, from: d) == 6
        // the minute of caution with Umm al-Qura (as «مؤذني»): the sunrise a minute earlier, Asr, Maghrib, Isha a minute later
        let ih = m == .ummalqura
        // as the tables of the times have it (the owner, Dec 10 2026): a prayer up to the next whole minute, the sunrise down
        func r(_ x: Date, _ add: Double) -> Date {
            let m = (x.timeIntervalSince1970 + add * 60) / 60
            return Date(timeIntervalSince1970: (add < 0 ? m.rounded(.down) : m.rounded(.up)) * 60)
        }
        let k = "\(dc.year!)-\(dc.month!)-\(dc.day!)"
        let c: Double = 0; _ = ih   // the minute of caution is the app's choice alone now (off unless asked)
        return [PWTime(id: k + "f", name: "الفجر", at: r(t.fajr, 0), isSunrise: false),
                PWTime(id: k + "s", name: "الشروق", at: Date(timeIntervalSince1970: (t.sunrise.timeIntervalSince1970 / 60).rounded(.down) * 60), isSunrise: true),
                PWTime(id: k + "d", name: friday ? "الجمعة" : "الظهر", at: r(t.dhuhr, 0), isSunrise: false),
                PWTime(id: k + "a", name: "العصر", at: r(t.asr, c), isSunrise: false),
                PWTime(id: k + "m", name: "المغرب", at: r(t.maghrib, c), isSunrise: false),
                PWTime(id: k + "i", name: "العشاء", at: r(t.isha, c), isSunrise: false)]
    }
    // the date (the owner, Dec 10 2026): the day and the Hijri date (Umm al-Qura), changing at midnight; the Gregorian too
    // where there is room. Arabic names, with the digits chosen for the widget
    static func ar(_ l: Locale, _ cal: String) -> Locale {
        let n = l.numberingSystem.identifier == "arab" ? "arab" : "latn"
        return Locale(identifier: "ar_SA@calendar=\(cal);numbers=\(n)")
    }
    static func hijri(_ d: Date, _ l: Locale) -> String {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .islamicUmmAlQura); f.locale = ar(l, "islamic-umalqura"); f.dateFormat = "EEEE d MMMM"
        return f.string(from: d)
    }
    static func greg(_ d: Date, _ l: Locale) -> String {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = ar(l, "gregorian"); f.dateFormat = "d MMMM"
        return f.string(from: d)
    }
    // the digits as the phone shows them (its language and region settings): 11:45 or ١١:٤٥
    static func clock(_ d: Date, _ l: Locale) -> String { let f = DateFormatter(); f.locale = l; f.dateFormat = "h:mm"; return f.string(from: d) }
}

// MARK: - the timeline: one entry now and one at each time of today and tomorrow, so «the next» moves on by itself

struct PWEntry: TimelineEntry {
    let date: Date
    let today: [PWTime]      // the six times of the day shown
    let next: PWTime?
    var place: String
    var locale: Locale = Locale.current
    // the two shown (the owner, Dec 10 2026): the one gone and the one coming; the first of them, in larger letters, is
    // the gone one until half the way to the next — then the coming one. After the sunrise the sunrise stays first for an
    // hour; after Isha, Isha stays first until the middle of the night (half way from Maghrib to Fajr)
    var top: PWTime? = nil
    var topPast = false
    var other: PWTime? = nil
    var otherPast = false
}

struct PWProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> PWEntry { entry(at: Date(), .makkah, .auto) }
    func snapshot(for configuration: PWConfig, in context: Context) async -> PWEntry {
        var e = entry(at: Date(), configuration.city, configuration.method); e.locale = configuration.digits.locale
        if configuration.city == .here { let pl = PWCalc.place(.here); if let n = await PWCalc.named(pl.lat, pl.lng) { e.place = n } }
        return e
    }
    func timeline(for configuration: PWConfig, in context: Context) async -> Timeline<PWEntry> {
        let now = Date()
        let mt = configuration.method
        var es = [entry(at: now, configuration.city, mt)]
        let pl = PWCalc.place(configuration.city)
        let cal = Calendar.current
        let days = [cal.date(byAdding: .day, value: -1, to: now)!, now, cal.date(byAdding: .day, value: 1, to: now)!]
        let all = days.flatMap { PWCalc.day($0, pl.lat, pl.lng, mt) }
        var marks: [Date] = all.map { $0.at }
        for i in 0..<max(0, all.count - 1) { marks.append(PWProvider.turn(all[i], all[i + 1], all)) }
        for t in marks where t > now && t < now.addingTimeInterval(36 * 3600) {
            es.append(entry(at: t.addingTimeInterval(1), configuration.city, mt))
        }
        let nextMidnight = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: now)!)
        es.append(entry(at: nextMidnight.addingTimeInterval(5), configuration.city, mt))
        es.sort { $0.date < $1.date }
        let lc = configuration.digits.locale
        let nm: String? = configuration.city == .here ? await PWCalc.named(pl.lat, pl.lng) : nil
        es = es.map { var x = $0; x.locale = lc; if let n = nm { x.place = n }; return x }
        return Timeline(entries: es, policy: .atEnd)
    }
    // where the first place passes from the gone time to the coming one
    static func turn(_ prev: PWTime, _ next: PWTime, _ all: [PWTime]) -> Date {
        if prev.isSunrise { return min(prev.at.addingTimeInterval(3600), next.at) }
        if prev.name == "العشاء", let mg = all.last(where: { $0.name == "المغرب" && $0.at < prev.at }) {
            return Date(timeIntervalSince1970: (mg.at.timeIntervalSince1970 + next.at.timeIntervalSince1970) / 2)
        }
        return Date(timeIntervalSince1970: (prev.at.timeIntervalSince1970 + next.at.timeIntervalSince1970) / 2)
    }
    func entry(at d: Date, _ c: PWCity, _ mt: PWMethod) -> PWEntry {
        let pl = PWCalc.place(c)
        let cal = Calendar.current
        let yesterday = PWCalc.day(cal.date(byAdding: .day, value: -1, to: d)!, pl.lat, pl.lng, mt)
        let today = PWCalc.day(d, pl.lat, pl.lng, mt)
        let tomorrow = PWCalc.day(cal.date(byAdding: .day, value: 1, to: d)!, pl.lat, pl.lng, mt)
        let all = yesterday + today + tomorrow
        let next = all.first { $0.at > d }
        let prev = all.last { $0.at <= d }
        // after Isha the list turns to tomorrow's
        let shown = (today.last.map { d > $0.at } ?? false) ? tomorrow : today
        var e = PWEntry(date: d, today: shown, next: next, place: pl.label)
        if let p = prev, let n = next {
            if d < PWProvider.turn(p, n, all) { e.top = p; e.topPast = true; e.other = n; e.otherPast = false }
            else { e.top = n; e.topPast = false; e.other = p; e.otherPast = true }
        } else { e.top = next }
        return e
    }
}

// MARK: - the looks

let pwGold = Color(red: 0.72, green: 0.54, blue: 0.18)
let pwInk = Color(red: 0.11, green: 0.16, blue: 0.23)
let pwCream = Color(red: 0.97, green: 0.945, blue: 0.89)

// «مضى» counts up from a time gone, «بقي» down to a time coming
struct PWCount: View {
    let t: PWTime; let past: Bool; let from: Date
    var body: some View {
        HStack(spacing: 3) {
            Text(past ? "مضى" : "بقي")
            if past { Text(timerInterval: t.at...Date.distantFuture, countsDown: false).monospacedDigit() }
            else { Text(timerInterval: from...max(from, t.at), countsDown: true).monospacedDigit() }
        }
    }
}

// one of the two: the name and its time, then «مضى/بقي» and the count
struct PWRow: View {
    let e: PWEntry; let t: PWTime; let past: Bool; let big: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 5) {
                Text(t.name).font(big ? .title3.bold() : .footnote.weight(.semibold))
                Text(PWCalc.clock(t.at, e.locale)).font((big ? Font.headline : Font.footnote).monospacedDigit())
            }
            .foregroundStyle(big ? pwInk : pwInk.opacity(0.75))
            PWCount(t: t, past: past, from: e.date)
                .font(big ? .subheadline.weight(.semibold) : .caption)
                .foregroundStyle(big ? pwGold : Color.secondary)
        }
    }
}

struct PWSmall: View {
    let e: PWEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(PWCalc.hijri(e.date, e.locale)).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            if let t = e.top { PWRow(e: e, t: t, past: e.topPast, big: true) }
            if let o = e.other { PWRow(e: e, t: o, past: e.otherPast, big: false) }
            Spacer(minLength: 0)
            Text(e.place).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct PWMedium: View {
    let e: PWEntry
    var body: some View {
      VStack(alignment: .leading, spacing: 4) {
        Text(PWCalc.hijri(e.date, e.locale) + " · " + PWCalc.greg(e.date, e.locale)).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 5) {
                if let t = e.top { PWRow(e: e, t: t, past: e.topPast, big: true) }
                if let o = e.other { PWRow(e: e, t: o, past: e.otherPast, big: false) }
                Spacer(minLength: 0)
                // the qibla, opened in the app (ltestament://qibla → js/qibla.js)
                Link(destination: URL(string: "ltestament://qibla")!) {
                    HStack(spacing: 3) { Image(systemName: "location.north.circle.fill"); Text("القبلة") }
                        .font(.caption.bold()).foregroundStyle(pwGold)
                }
                Text(e.place).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
            .frame(width: 112, alignment: .leading)
            VStack(spacing: 2) {
                ForEach(e.today) { t in
                    let on = t.id == e.top?.id
                    HStack {
                        Text(t.name).font(.footnote.weight(on ? .bold : .regular))
                        Spacer()
                        Text(PWCalc.clock(t.at, e.locale)).font(.footnote.monospacedDigit().weight(on ? .bold : .regular))
                    }
                    .foregroundStyle(on ? pwInk : (t.isSunrise ? Color.secondary : pwInk.opacity(0.85)))
                    .padding(.horizontal, 7).padding(.vertical, 1)
                    .background(RoundedRectangle(cornerRadius: 6).fill(on ? pwGold.opacity(0.28) : Color.clear))
                }
            }
        }
      }
    }
}

struct PWLockRect: View {
    let e: PWEntry
    // the lock screen (the owner, Dec 11 2026): a live count takes all the width it is given and pushed the names into
    // two lines; now each line is fixed — the prayer and its time, its count on its own line, the other prayer small
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let t = e.top {
                HStack(spacing: 5) {
                    Text(t.name).font(.headline)
                    Text(PWCalc.clock(t.at, e.locale)).font(.headline.monospacedDigit())
                }
                .lineLimit(1)
                HStack(spacing: 4) {
                    Text(e.topPast ? "مضى" : "بقي").font(.subheadline)
                    // a live count sizes itself for its longest form (h:mm:ss): given a narrow fixed box it was cut to
                    // «…52» (the owner, Dec 14 2026); now it has the rest of the line
                    count(t, e.topPast).font(.title3.weight(.semibold).monospacedDigit())
                        .frame(maxWidth: .infinity, alignment: .leading).minimumScaleFactor(0.7)
                }
                .lineLimit(1)
            }
            if let o = e.other {
                // the other prayer: its name and its count only — with its time too, the line did not fit
                HStack(spacing: 3) {
                    Text(o.name)
                    Text(e.otherPast ? "مضى" : "بقي")
                    count(o, e.otherPast).monospacedDigit().frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(.caption2).lineLimit(1).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    @ViewBuilder func count(_ t: PWTime, _ past: Bool) -> some View {
        if past { Text(timerInterval: t.at...Date.distantFuture, countsDown: false) }
        else { Text(timerInterval: e.date...max(e.date, t.at), countsDown: true) }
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
                if let n = e.top { Text("\(n.name) \(PWCalc.clock(n.at, e.locale))") } else { Text("مواقيت الصلاة") }
            default: PWSmall(e: e)
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, e.locale)
        .containerBackground(for: .widget) {
            if family == .systemSmall || family == .systemMedium { pwCream } else { Color.clear }
        }
    }
}

struct PrayerTimesWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "lt.prayer", intent: PWConfig.self, provider: PWProvider()) { e in PWView(e: e) }
            .configurationDisplayName("مواقيت الصلاة")
            .description("الصلاة الماضية وما مضى عليها، والقادمة وما بقي عليها.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct LTWidgets: WidgetBundle {
    var body: some Widget { PrayerTimesWidget() }
}
