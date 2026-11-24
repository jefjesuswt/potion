import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kmp.library)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.compose.multiplatform)
}

kotlin {
    jvmToolchain(17)

    android {
        namespace = "dev.potion.ui"
        compileSdk = libs.versions.android.compileSdk.get().toInt()
        minSdk = libs.versions.android.minSdk.get().toInt()
        compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
        androidResources { enable = true }
    }
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            api(projects.shared)
            api(libs.compose.runtime)
            api(libs.compose.foundation)
            api(libs.compose.ui)
            api(libs.compose.material3)
            implementation(libs.compose.components.resources)
        }
        androidMain.dependencies {
            implementation(libs.activity.compose)
            implementation(libs.zxing.core)
            implementation(libs.zxing.android)
        }
        val desktopMain by getting {
            dependencies {
                implementation(libs.zxing.core)
            }
        }
        commonTest.dependencies {
            implementation(libs.kotlin.test)
        }
        // Skiko nativo para renderizar mascotas a PNG en los tests de escritorio.
        val desktopTest by getting { dependencies { implementation(compose.desktop.currentOs) } }
    }
}

compose.resources {
    publicResClass = false
    packageOfResClass = "dev.potion.ui.resources"
}

// Los renders de mascotas (MascotGridRender, MascotExpressionRender) solo corren si se piden:
// ./gradlew :ui:desktopTest -Dmascot.render=true -Dmascot.out=<carpeta>
tasks.withType<Test>().configureEach {
    listOf("mascot.render", "mascot.out").forEach { k ->
        providers.systemProperty(k).orNull?.let { systemProperty(k, it) }
    }
}
