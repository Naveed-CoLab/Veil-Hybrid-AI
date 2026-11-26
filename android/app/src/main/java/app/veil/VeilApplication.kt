package app.veil

import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.initialize

class VeilApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(context = this)
        // App Check is required by Firebase AI Logic. The hackathon accepts debug tokens:
        // the token is printed in Logcat (tag DebugAppCheckProvider) on first launch.
        // Register it in Firebase console > App Check > Apps > Veil Android > Manage debug tokens.
        Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
    }
}
