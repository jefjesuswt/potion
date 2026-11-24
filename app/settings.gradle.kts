rootProject.name = "potion-app"

enableFeaturePreview("TYPESAFE_PROJECT_ACCESSORS")

pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

// Descarga el JDK de la toolchain (21) en ~/.gradle/jdks si la máquina no lo tiene (docs/decisions/0032).
plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0"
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
