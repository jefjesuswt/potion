package dev.potion.shared.transport

import kotlinx.coroutines.flow.Flow

/** Borde de transporte: abre una conexión de texto con el hub. Los tests usan uno falso. */
fun interface HubSocket {
    /** Conecta o lanza una excepción. La conexión se cierra al cancelar la corrutina o al llamar a [Connection.close]. */
    suspend fun connect(url: String): Connection

    interface Connection {
        /** Frames de texto entrantes. Termina cuando el hub cierra la conexión (o falla con el error de red). */
        val incoming: Flow<String>
        suspend fun send(text: String)
        suspend fun close()
    }
}
