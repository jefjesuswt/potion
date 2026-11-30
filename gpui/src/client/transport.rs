use super::{BoxFuture, HubConnection, HubSocket};
use async_tungstenite::tungstenite::Message;
use async_tungstenite::{WebSocketReceiver, WebSocketSender};
use futures_lite::{AsyncRead, AsyncWrite, StreamExt};

/// Production WebSocket socket backed by `async-tungstenite` + `smol`.
pub struct WsHubSocket;

struct WsConnection<S> {
    sink: smol::lock::Mutex<WebSocketSender<S>>,
    stream: smol::lock::Mutex<WebSocketReceiver<S>>,
}

impl<S> HubConnection for WsConnection<S>
where
    S: AsyncRead + AsyncWrite + Unpin + Send + Sync + 'static,
{
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>> {
        Box::pin(async move {
            let mut sink = self.sink.lock().await;
            sink.send(Message::Text(text.into()))
                .await
                .map_err(|e| e.to_string())
        })
    }

    fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>> {
        Box::pin(async move {
            let mut stream = self.stream.lock().await;
            loop {
                match stream.next().await? {
                    Ok(Message::Text(txt)) => return Some(Ok(txt.to_string())),
                    Ok(Message::Close(_)) => return None,
                    Ok(Message::Ping(_))
                    | Ok(Message::Pong(_))
                    | Ok(Message::Binary(_))
                    | Ok(Message::Frame(_)) => continue,
                    Err(e) => return Some(Err(e.to_string())),
                }
            }
        })
    }

    fn close(&self) -> BoxFuture<'_, ()> {
        Box::pin(async move {
            let mut sink = self.sink.lock().await;
            let _ = sink.close(None).await;
        })
    }
}

impl HubSocket for WsHubSocket {
    fn connect(&self, url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        let url = url.to_string();
        Box::pin(async move {
            let (ws, _) = async_tungstenite::smol::connect_async(&url)
                .await
                .map_err(connect_error)?;
            let (sink, stream) = ws.split();
            let conn: Box<dyn HubConnection> = Box::new(WsConnection {
                sink: smol::lock::Mutex::new(sink),
                stream: smol::lock::Mutex::new(stream),
            });
            Ok(conn)
        })
    }
}

/// Why the socket didn't open, in English: an OS error (`io::Error`) comes localized on Windows
/// ("No se puede establecer una conexión…"), so it is reduced to its `ErrorKind`, which std names in English.
pub(crate) fn connect_error(e: async_tungstenite::tungstenite::Error) -> String {
    match e {
        async_tungstenite::tungstenite::Error::Io(io) => io.kind().to_string(),
        other => other.to_string(),
    }
}
