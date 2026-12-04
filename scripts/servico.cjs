// Instala o app como serviço do Windows (inicia com o computador, reinicia sozinho se cair).
// Uso, em um PowerShell **como Administrador**, na pasta do projeto:
//   npm run build            (uma vez, e a cada atualização do código)
//   npm run servico instalar | remover | iniciar | parar
const path = require('node:path');
const fs = require('node:fs');

if (process.platform !== 'win32') {
  console.error('Este script só funciona no Windows.');
  process.exit(1);
}
const { Service } = require('node-windows');

const raiz = path.resolve(__dirname, '..');
const script = path.join(raiz, 'server', 'dist', 'index.js');

const svc = new Service({
  name: 'apptd3',
  description: 'apptd3 - acompanhamento de Tesouro Direto (API + telas em http://localhost:3001)',
  script,
  workingdirectory: path.join(raiz, 'server'),
  env: [
    { name: 'NODE_ENV', value: 'production' },
    { name: 'SERVE_WEB', value: 'true' },
  ],
  wait: 2,        // segundos antes de reiniciar após uma queda
  grow: 0.5,
  maxRestarts: 10,
});

const acao = process.argv[2];
svc.on('install', () => { console.log('Serviço instalado. Iniciando…'); svc.start(); });
svc.on('alreadyinstalled', () => console.log('O serviço já está instalado.'));
svc.on('start', () => console.log('Serviço iniciado. Abra http://localhost:3001'));
svc.on('stop', () => console.log('Serviço parado.'));
svc.on('uninstall', () => console.log('Serviço removido.'));
svc.on('error', (e) => console.error('Erro:', e));

switch (acao) {
  case 'instalar':
    if (!fs.existsSync(script)) { console.error('Compile antes: npm run build'); process.exit(1); }
    svc.install(); break;
  case 'remover': svc.uninstall(); break;
  case 'iniciar': svc.start(); break;
  case 'parar': svc.stop(); break;
  default:
    console.log('Uso: npm run servico <instalar|remover|iniciar|parar>');
}
