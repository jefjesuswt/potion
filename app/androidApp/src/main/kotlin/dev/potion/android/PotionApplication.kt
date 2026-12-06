package dev.potion.android

import android.app.Application
import dev.potion.shared.PotionGraph

/** El grafo vive lo que vive el proceso: girar la pantalla no corta la conexión con el hub. */
class PotionApplication : Application() {
    lateinit var graph: PotionGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = PotionGraph(
            KeystoreEndpointStore(this),
            PrefsSeqStore(this),
            clientName = "android",
            themeStore = PrefsThemeStore(this),
            reduceMotionStore = PrefsReduceMotionStore(this),
            playfulModeStore = PrefsPlayfulModeStore(this),
            environmentFilterStore = PrefsEnvironmentFilterStore(this),
        )
    }
}
