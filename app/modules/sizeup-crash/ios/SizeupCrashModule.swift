import ExpoModulesCore

/// Hands over what was noted when Sizeup last closed by itself (B17).
public class SizeupCrashModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SizeupCrash")

    Function("take") { () -> [String: Any] in
      var info = utsname()
      uname(&info)
      let model = withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
      let v = ProcessInfo.processInfo.operatingSystemVersion
      return ["device": model, "os": "\(v.majorVersion).\(v.minorVersion)", "notes": CrashNotes.take()]
    }
  }
}
