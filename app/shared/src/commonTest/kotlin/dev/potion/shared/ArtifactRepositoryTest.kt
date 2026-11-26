package dev.potion.shared

import dev.potion.shared.data.ArtifactRepository
import dev.potion.shared.protocol.Artifact
import dev.potion.shared.protocol.ArtifactLink
import dev.potion.shared.protocol.ArtifactLinkPayload
import dev.potion.shared.protocol.ArtifactVersion
import dev.potion.shared.protocol.BrowserProjectPayload
import dev.potion.shared.protocol.ProtocolJson
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals

class ArtifactRepositoryTest {
    private fun artifact(dir: String, name: String, at: Long) = Artifact(dir, name, name, "index.html", 1, listOf(ArtifactVersion(1, at)))

    @Test fun laGaleriaJuntaLosProyectosSinRepetirCarpetasYLaMasNuevaPrimero() = runTest {
        val api = FakeApi()
        // FakeApi responde lo mismo a todos los artifacts.list: basta para ver orden y carpetas pedidas.
        api.answers["artifacts.list"] = CompletableDeferred(
            ProtocolJson.encodeToJsonElement(ListSerializer(Artifact.serializer()), listOf(artifact("/p", "viejo", 1), artifact("/p", "nuevo", 9))),
        )
        val repo = ArtifactRepository(api) { "ws://hub.local:7317/ws" }
        val list = repo.list(listOf("/p", "/p", ""))
        assertEquals(listOf("nuevo", "viejo"), list.map { it.name })
        assertEquals(listOf(BrowserProjectPayload("/p")), api.payloads.filterIsInstance<BrowserProjectPayload>())
    }

    @Test fun laUrlDelVisorEsLaBaseHttpDelHubMasElEnlaceFirmado() = runTest {
        val api = FakeApi()
        api.answers["artifact.link"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ArtifactLink.serializer(), ArtifactLink("/artifacts/1.ab/cA/demo/v2/index.html")))
        val repo = ArtifactRepository(api) { "ws://hub.local:7317/ws" }
        assertEquals("http://hub.local:7317/artifacts/1.ab/cA/demo/v2/index.html", repo.url(artifact("/p", "demo", 1)))
        assertEquals(ArtifactLinkPayload("/p", "demo"), api.payloads.last())
    }
}
