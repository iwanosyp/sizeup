package au.sizeup.crash

import android.app.Application
import android.content.Context
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

/** Starts the note as the app starts, before any screen, so a crash while opening is caught too. */
class SizeupCrashPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
      listOf(object : ApplicationLifecycleListener {
        override fun onCreate(application: Application) = CrashNotes.install(application)
      })
}
