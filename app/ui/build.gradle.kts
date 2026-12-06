import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kmp.library)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.compose.multiplatform)
}

kotlin {
    jvmToolchain(21)

    android {
        namespace = "dev.potion.ui"
        compileSdk = libs.versions.android.compileSdk.get().toInt()
        minSdk = libs.versions.android.minSdk.get().toInt()
        compilerOptions { jvmTarget.set(JvmTarget.JVM_21) }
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
            // Emulador VT (alt screen, 256/truecolor) y su lienzo Compose: docs/decisions/0031.
            implementation(libs.terminal.core)
            implementation(libs.terminal.ui)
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
        val desktopTest by getting { dependencies { implementation(compose.desktop.currentOs); implementation(libs.compose.ui.test) } }
    }
}

compose.resources {
    publicResClass = false
    packageOfResClass = "dev.potion.ui.resources"
}

// Los renders de mascotas (MascotGridRender, MascotExpressionRender) solo corren si se piden:
// ./gradlew :ui:desktopTest -Dmascot.render=true -Dmascot.out=<carpeta>
// protocol/examples/reactions.json es la fuente única de las frases del modo lúdico (ReactionPhrasesParityTest).
tasks.withType<Test>().configureEach {
    systemProperty("potion.protocolExamples", rootDir.resolve("../protocol/examples").absolutePath)
    listOf("mascot.render", "mascot.out").forEach { k ->
        providers.systemProperty(k).orNull?.let { systemProperty(k, it) }
    }
}
