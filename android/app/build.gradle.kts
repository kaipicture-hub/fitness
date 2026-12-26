import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "de.kaipicture.fitness"
    compileSdk = 36 // TODO(in CI prüfen): neueste von AGP unterstützte stabile API (architektur.md §4)

    defaultConfig {
        applicationId = "de.kaipicture.fitness"
        minSdk = 29
        targetSdk = 36
        // Release: versionName = Tag, versionCode = (major*10000 + minor*100 + patch)*100 + rc (rc-Nummer; ohne -rc 99), siehe release.yml
        versionCode = (System.getenv("FITNESS_VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("FITNESS_VERSION_NAME") ?: "0.0.0-dev"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // Release-Seite: Platzhalter, CI/Release setzen den echten Wert per Umgebung. Die client_id steht fest in
        // AppConfig.kt, weil sie zum App-Link im Manifest passen muss (Auflage A1).
        buildConfigField("String", "RELEASES_URL", "\"" + (System.getenv("FITNESS_RELEASES_URL") ?: "https://releases.example.invalid/") + "\"")
    }

    // Signierung nur, wenn die Umgebung sie liefert (CI-Release, WP13). Nie Schlüssel/Passwörter im Repo.
    val keystorePfad = System.getenv("ANDROID_KEYSTORE_PATH")
    if (keystorePfad != null) {
        signingConfigs {
            create("release") {
                storeFile = file(keystorePfad)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            isDebuggable = true
        }
        release {
            isDebuggable = false // nie ein debugbarer Release (WebView-Debugging hängt daran, MainActivity prüft zusätzlich)
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystorePfad != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }

    lint {
        abortOnError = true
        warningsAsErrors = false
        checkReleaseBuilds = false
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.work.runtime)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.exifinterface)
    implementation(libs.okhttp)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.core)
}
