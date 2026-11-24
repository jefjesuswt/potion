package dev.potion.android

import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import dev.potion.ui.app.PotionApp

class MainActivity : ComponentActivity() {
    private val graph get() = (application as PotionApplication).graph
    private val localNetworkPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) graph.hub.retryNow()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        requestLocalNetworkIfNeeded()
        setContent { PotionApp(graph, defaultHubUrl = "ws://100.") }
    }

    private fun requestLocalNetworkIfNeeded() {
        if (Build.VERSION.SDK_INT < 37) return
        val perm = "android.permission.ACCESS_LOCAL_NETWORK"
        if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {
            localNetworkPermission.launch(perm)
        }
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
