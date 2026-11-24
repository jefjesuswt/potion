package dev.potion.desktop

import dev.potion.shared.client.HubEndpoint
import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class LocalHubTest {
    @Test fun parseaFlagsDeArranqueSinTocarConfigPorDefecto() {
        val def = File("/tmp/def-cfg")
        val plain = parseLaunchArgs(emptyArray(), def)
        assertEquals(def, plain.configDir)
        assertNull(plain.explicit)
        assertNull(plain.discoverHome)

        val byHome = parseLaunchArgs(arrayOf("--potion-home", "/tmp/demo-hub"), def)
        assertEquals(File("/tmp/demo-hub/.desktop-config"), byHome.configDir)
        assertEquals("/tmp/demo-hub", byHome.discoverHome)
        assertNull(byHome.explicit)

        val byUrl = parseLaunchArgs(arrayOf("--url", "ws://127.0.0.1:7399/ws", "--token", "tok123"), def)
        assertEquals(HubEndpoint("ws://127.0.0.1:7399/ws", "tok123"), byUrl.explicit)
        assertNull(byUrl.discoverHome)
    }

    @Test fun leeTokenYPuertoDelHubLocal() {
        val home = Files.createTempDirectory("potion-home").toFile()
        assertNull(LocalHub.discover(mapOf("POTION_HOME" to home.path)))
        home.resolve("token").writeText("abc123\n")
        home.resolve("config.yaml").writeText("host: 127.0.0.1\nport: 7400 # otro\n")
        val ep = LocalHub.discover(mapOf("POTION_HOME" to home.path))!!
        assertEquals("ws://127.0.0.1:7400/ws", ep.url)
        assertEquals("abc123", ep.token)
    }

    @Test fun sinConfigUsaElPuertoPorDefecto() {
        assertEquals(7317, LocalHub.port(Files.createTempDirectory("x").toFile().resolve("config.yaml")))
    }

    @Test fun elEmparejamientoSeGuardaSoloParaElUsuario() {
        val f = Files.createTempDirectory("cfg").toFile().resolve("endpoint.json")
        FileEndpointStore(f).save(dev.potion.shared.client.HubEndpoint("ws://h/ws", "t"))
        assertEquals("t", FileEndpointStore(f).load()!!.token)
        // Volver a emparejar reemplaza el anterior (en Windows, renombrar encima de un archivo existente fallaba).
        FileEndpointStore(f).save(dev.potion.shared.client.HubEndpoint("ws://h2/ws", "t2"))
        assertEquals("t2", FileEndpointStore(f).load()!!.token)
        // Permisos 0600 donde los hay; en Windows la carpeta del usuario ya es privada por su ACL.
        if (f.toPath().fileSystem.supportedFileAttributeViews().contains("posix")) {
            assertEquals("rw-------", java.nio.file.attribute.PosixFilePermissions.toString(Files.getPosixFilePermissions(f.toPath())))
        }
    }
}
