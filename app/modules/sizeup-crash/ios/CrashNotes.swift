import Foundation
import MetricKit

/**
 The iPhone half of crash notes (B17, docs/crash-alerts.md), for the iPhone app (L3). Only the kind of
 error and where in the code it stopped. Never the error's own message: that can hold what was typed or
 shared (G5).

 Two sources. An exception is written down as the app closes. Everything else, such as a fault in the
 map's machine code, a Swift trap or not answering, comes from Apple's MetricKit, which hands it over
 the next time the app opens.
 */
final class CrashNotes: NSObject, MXMetricManagerSubscriber {
  static let shared = CrashNotes()
  static let mostFrames = 30
  static let mostNotes = 5
  private static var before: (@convention(c) (NSException) -> Void)?
  private static let lock = NSLock()

  private static func file(_ name: String) -> URL? {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?.appendingPathComponent(name)
  }
  private static var exceptionFile: URL? { file("crash-exception.json") }
  private static var appleFile: URL? { file("crash-apple.json") }

  func install() {
    if let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first {
      try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }
    CrashNotes.before = NSGetUncaughtExceptionHandler()
    NSSetUncaughtExceptionHandler { exception in
      CrashNotes.write([CrashNotes.note(exception)], to: CrashNotes.exceptionFile)
      CrashNotes.before?(exception)
    }
    MXMetricManager.shared.add(self)
  }

  /// React Native puts the error's message after the exception's name ("RCTFatalException: ..."), so only the first word is kept.
  private static func note(_ e: NSException) -> [String: Any] {
    let name = String(e.name.rawValue.prefix { $0.isLetter || $0.isNumber || $0 == "_" || $0 == "." })
    return ["at": Date().timeIntervalSince1970 * 1000, "kind": "ios", "name": name, "frames": e.callStackSymbols.prefix(mostFrames).compactMap(frame)]
  }

  /// "3   Sizeup   0x0000000102a4c1f8 -[MLRNStyle setIconPadding:] + 312" as "Sizeup.-_MLRNStyle_setIconPadding__:312".
  private static func frame(_ line: String) -> String? {
    let parts = line.split(separator: " ", omittingEmptySubsequences: true)
    guard parts.count >= 6, let plus = parts.lastIndex(of: "+"), plus > 3, plus + 1 < parts.count else { return nil }
    let symbol = parts[3..<plus].joined(separator: "_")
    let plain = String("\(parts[1]).\(symbol)".map { $0.isASCII && ($0.isLetter || $0.isNumber || "._$<>-".contains($0)) ? $0 : "_" }.prefix(150))
    return "\(plain):\(parts[plus + 1])"
  }

  func didReceive(_ payloads: [MXDiagnosticPayload]) {
    var notes: [[String: Any]] = []
    for p in payloads {
      let at = p.timeStampEnd.timeIntervalSince1970 * 1000
      for c in p.crashDiagnostics ?? [] {
        // An exception is noted as it happens, so Apple's copy of the same crash is left out.
        if #available(iOS 17.0, *), c.exceptionReason != nil { continue }
        notes.append(["at": at, "kind": "ios", "name": "Signal\(c.signal?.intValue ?? 0)", "frames": CrashNotes.frames(c.callStackTree)])
      }
    }
    CrashNotes.lock.lock()
    defer { CrashNotes.lock.unlock() }
    CrashNotes.write(Array((CrashNotes.read(CrashNotes.appleFile) + notes).suffix(CrashNotes.mostNotes)), to: CrashNotes.appleFile)
  }

  /// The thread that crashed, innermost first. Apple gives a place in the app's file, not a name: the build's dSYM turns it into one.
  private static func frames(_ tree: MXCallStackTree) -> [String] {
    guard let top = (try? JSONSerialization.jsonObject(with: tree.jsonRepresentation())) as? [String: Any] else { return [] }
    let stacks = ((top["callStackTree"] as? [String: Any]) ?? top)["callStacks"] as? [[String: Any]] ?? []
    let stack = stacks.first { $0["threadAttributed"] as? Bool == true } ?? stacks.first
    var next = (stack?["callStackRootFrames"] as? [[String: Any]])?.first
    var out: [String] = []
    while let f = next, out.count < mostFrames {
      if let binary = f["binaryName"] as? String, let offset = f["offsetIntoBinaryTextSegment"] as? Int { out.append("\(binary):\(offset)") }
      next = (f["subFrames"] as? [[String: Any]])?.first
    }
    return out
  }

  private static func write(_ notes: [[String: Any]], to url: URL?) {
    guard let url = url, let data = try? JSONSerialization.data(withJSONObject: notes) else { return }
    try? data.write(to: url, options: .atomic)
  }
  private static func read(_ url: URL?) -> [[String: Any]] {
    guard let url = url, let data = try? Data(contentsOf: url) else { return [] }
    return (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
  }

  /// Everything noted, once: deleted as it is read.
  static func take() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    let all = read(exceptionFile) + read(appleFile)
    for url in [exceptionFile, appleFile] { if let url = url { try? FileManager.default.removeItem(at: url) } }
    return all
  }
}
