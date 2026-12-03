import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.compose.multiplatform)
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(projects.ui)
    implementation(compose.desktop.currentOs)
    implementation(libs.coroutines.swing)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.compose.ui.test)
}

compose.desktop {
    application {
        mainClass = "dev.potion.desktop.MainKt"
        nativeDistributions {
            targetFormats(TargetFormat.Deb, TargetFormat.AppImage)
            packageName = "potion"
            packageVersion = "0.2.0"
            linux { iconFile.set(project.file("src/main/resources/potion-icon.png")) }
        }
    }
}

// La prueba de punta a punta usa un hub real con Claude (gasta cuota): solo corre si se le pasa el hub.
// Ver app/scripts/e2e-desktop.sh.
tasks.test {
    listOf("POTION_E2E_HOME", "POTION_E2E_PROJECT", "POTION_E2E_EVIDENCE", "POTION_TERMINAL_HOME").forEach { k -> System.getenv(k)?.let { environment(k, it) } }
    inputs.property("e2e", System.getenv("POTION_E2E_HOME") ?: "")
    inputs.property("terminalLive", System.getenv("POTION_TERMINAL_HOME") ?: "")
}

// Banco de pruebas de las mascotas: expresiones, giros, acciones y escenas de dos.
tasks.register<JavaExec>("runMascots") {
    group = "application"
    description = "Abre el banco de pruebas de las mascotas"
    mainClass.set("dev.potion.desktop.MascotPlaygroundMainKt")
    classpath = sourceSets["main"].runtimeClasspath
}
