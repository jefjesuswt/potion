rootProject.name = "potion-app"

enableFeaturePreview("TYPESAFE_PROJECT_ACCESSORS")

pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}

// shared: protocolo, cliente del hub y repositorios (sin Compose).
// ui: pantallas Compose Multiplatform, comunes a Android y escritorio.
include(":shared", ":ui", ":androidApp", ":desktopApp")
