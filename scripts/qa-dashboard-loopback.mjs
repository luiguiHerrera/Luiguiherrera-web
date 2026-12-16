// The proxy has no upstream. It also covers browser-followed cross-origin redirects.
import {createServer} from 'node:net';
import {once} from 'node:events';

export async function launchLoopbackBrowser(browserType) {
  const sink = createServer(socket => socket.destroy());
  sink.listen(0, '127.0.0.1');
  await once(sink, 'listening');
  try {
    const browser = await browserType.launch({proxy:{
      server: 'http://127.0.0.1:' + sink.address().port,
      bypass: '127.0.0.1',
    }});
    browser.once('disconnected', () => sink.close());
    return browser;
  } catch (error) {
    sink.close();
    throw error;
  }
}
