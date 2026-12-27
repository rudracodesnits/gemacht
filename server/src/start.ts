import 'dotenv/config';
import { createApp } from './index';
import { createProvider } from './providers';
const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Invalid PORT');
const provider = createProvider();
const server = createApp(provider).listen(port, () =>
  console.log('gemacht', provider.name, port),
);
server.requestTimeout = 20000;
server.setTimeout(provider.name === 'hybrid' ? 32000 : 25000);
