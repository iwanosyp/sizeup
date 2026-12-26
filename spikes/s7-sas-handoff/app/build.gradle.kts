plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.iwanosyp.firewise.s7"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.iwanosyp.firewise.s7"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1-s7"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
