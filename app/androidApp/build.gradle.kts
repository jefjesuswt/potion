plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "dev.potion.android"
    compileSdk = libs.versions.android.compileSdk.get().toInt()

    defaultConfig {
        applicationId = "dev.potion"
        minSdk = libs.versions.android.minSdk.get().toInt()
        targetSdk = libs.versions.android.targetSdk.get().toInt()
        versionCode = 200
        versionName = "0.2.0"
    }
    signingConfigs {
        // Clave dedicada de Potion en esta máquina (sin pisar ~/.android/debug.keystore de otros proyectos).
        val potionKeystore = file("${System.getProperty("user.home")}/.android/potion-debug.keystore")
        if (potionKeystore.exists()) {
            getByName("debug") {
                storeFile = potionKeystore
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }
    buildTypes {
        // Firmada con la clave de debug para instalarla sobre la de debug sin perder datos. La debug es debuggable
        // y ART no optimiza: abrir una tarjeta tardaba ~1 s. Para probar el rendimiento real, installRelease.
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(projects.ui)
    implementation(libs.activity.compose)
    implementation(libs.coroutines.android)
    implementation(libs.security.crypto)
}
