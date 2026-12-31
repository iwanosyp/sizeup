import ExpoModulesCore
import UIKit

/// Starts the note as the app starts, before any screen.
public class SizeupCrashDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    CrashNotes.shared.install()
    return true
  }
}
