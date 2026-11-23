package dev.potion.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import dev.potion.ui.app.PotionApp

class MainActivity : ComponentActivity() {
    private val graph get() = (application as PotionApplication).graph

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent { PotionApp(graph, defaultHubUrl = "ws://100.") }
    }

    // En segundo plano, el hub manda push (ntfy) en lugar de esperar a que mires la app.
    override fun onStart() {
        super.onStart()
        graph.hub.setForeground(true)
    }

    override fun onStop() {
        graph.hub.setForeground(false)
        super.onStop()
    }
}
