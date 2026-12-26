plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.iwanosyp.sizeup.s19.poster"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.iwanosyp.sizeup.s19.poster"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1-s19"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
