import 'dotenv/config';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import db from './database.js';

const PREFIX = '!';
const START_BANK = 5000;
const START_CASH = 500;
const DAILY_REWARD = 500;
const ROB_COOLDOWN_MS = 60 * 60 * 1000;
const FARM_COST = 12000;
const SEEDS = {
  milho: { cost: 80, duration: 2 * 60 * 60 * 1000, sell: 180, label: 'Milho' },
  feijao: { cost: 100, duration: 3 * 60 * 60 * 1000, sell: 240, label: 'Feijão' },
  tomate: { cost: 50, duration: 60 * 60 * 1000, sell: 120, label: 'Tomate' }
};
const ANIMALS = {
  galinha: { cost: 450, feed: 35, product: 'ovos', amount: 3 },
  vaca: { cost: 2400, feed: 120, product: 'leite', amount: 2 },
  porco: { cost: 1600, feed: 90, product: 'carne', amount: 1 }
};
const MINERS = {
  basica: { cost: 10000, ratePerHour: 0.00002, label: 'Básica' },
  avancada: { cost: 100000, ratePerHour: 0.00025, label: 'Avançada' }
};

const money = n => `R$ ${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`;
const btc = n => `${Number(n).toFixed(8)} BTC`;
const now = () => Date.now();

function unwrapMessage(message) {
  let m = message;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2) {
    m = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message;
  }
  return m;
}
function getText(message) {
  const m = unwrapMessage(message);
  return m?.conversation
    || m?.extendedTextMessage?.text
    || m?.imageMessage?.caption
    || m?.videoMessage?.caption
    || '';
}
function getMentions(message) {
  const m = unwrapMessage(message);
  return m?.extendedTextMessage?.contextInfo?.mentionedJid || [];
}
function jidToId(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}
function getPlayer(groupId, userId) {
  return db.prepare('SELECT * FROM players WHERE group_id=? AND user_id=?').get(groupId, userId);
}
function ensurePlayer(groupId, userId, pushName = 'Morador') {
  let player = getPlayer(groupId, userId);
  if (!player) {
    db.prepare(`INSERT INTO players
      (group_id,user_id,name,cash,bank,created_at,last_daily,last_work,last_rob)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(groupId, userId, pushName || 'Morador', START_CASH, START_BANK, now(), 0, 0, 0);
    player = getPlayer(groupId, userId);
  }
  return player;
}
function replyText(text, mentions = []) {
  return { text, mentions };
}
function cooldownRemaining(last, cooldown) {
  return Math.max(0, cooldown - (now() - Number(last || 0)));
}
function fmtTime(ms) {
  const mins = Math.ceil(ms / 60000);
  return `${mins} minuto(s)`;
}

async function handleCommand(sock, msg) {
  const jid = msg.key.remoteJid;
  if (!jid?.endsWith('@g.us') || msg.key.fromMe) return; // somente grupos
  const senderJid = msg.key.participant || msg.key.remoteJid;
  const userId = jidToId(senderJid);
  const text = getText(msg.message).trim();
  if (!text.startsWith(PREFIX)) return;

  const [rawCommand, ...args] = text.slice(PREFIX.length).trim().split(/\s+/);
  const command = (rawCommand || '').toLowerCase();
  const player = getPlayer(jid, userId);
  const name = msg.pushName || 'Morador';

  const send = async (body, mentions = []) =>
    sock.sendMessage(jid, replyText(body, mentions), { quoted: msg });

  if (command === 'menu' || command === 'ajuda') {
    return send(
`🏙️ *BRASIL CITY RP — MENU*

👤 *PERSONAGEM*
!criar | !perfil | !saldo | !diario

💼 *TRABALHO E BANCO*
!trabalhar | !banco | !depositar valor | !sacar valor

🚨 *CRIME (FICTÍCIO)*
!roubar @membro

🌾 *FAZENDA*
!comprarfazenda | !fazenda
!plantar milho 2 | !colher
!compraranimal galinha | !animais
!alimentar | !estoque
!venderproducao milho 2

₿ *MINERADORA (BITCOIN FICTÍCIO)*
!comprarmineradora basica
!ligarmineradora | !desligarmineradora
!bitcoin | !sacarbtc

📌 Todos os valores e Bitcoins são moedas virtuais do jogo.
O jogo funciona somente neste grupo.`
    );
  }

  if (command === 'criar') {
    if (player) return send('Você já tem personagem! Digite !perfil.');
    ensurePlayer(jid, userId, name);
    return send(`🎉 *PERSONAGEM CRIADO!*\n👤 ${name}\n💵 Carteira: ${money(START_CASH)}\n🏦 Banco: ${money(START_BANK)}\n🏠 Fazenda: não possui\n⛏️ Mineradora: não possui\n\nDigite !menu para jogar.`);
  }

  if (!player) return send('Você ainda não tem personagem. Digite !criar para começar.');

  if (command === 'perfil') {
    return send(`👤 *PERFIL — ${player.name}*\n💵 Carteira: ${money(player.cash)}\n🏦 Banco: ${money(player.bank)}\n🌾 Fazenda: ${player.farm ? 'Sim' : 'Não'}\n🐔 Animais: ${player.animals}\n₿ Bitcoin virtual: ${btc(player.btc)}\n⛏️ Mineradoras: ${player.miners}\n⭐ Nível: ${player.level}`);
  }

  if (command === 'saldo' || command === 'banco') {
    return send(`🏦 *SUA CONTA*\n💵 Carteira: ${money(player.cash)}\n🏦 Banco: ${money(player.bank)}\n₿ BTC virtual: ${btc(player.btc)}`);
  }

  if (command === 'diario') {
    const wait = cooldownRemaining(player.last_daily, 24 * 60 * 60 * 1000);
    if (wait) return send(`⏳ Você já recebeu seu bônus diário. Volte em ${fmtTime(wait)}.`);
    db.prepare('UPDATE players SET cash=cash+?, last_daily=? WHERE group_id=? AND user_id=?')
      .run(DAILY_REWARD, now(), jid, userId);
    return send(`🎁 BÔNUS DIÁRIO!\nVocê recebeu ${money(DAILY_REWARD)} na carteira.`);
  }

  if (command === 'trabalhar') {
    const wait = cooldownRemaining(player.last_work, 30 * 60 * 1000);
    if (wait) return send(`🕒 Você precisa descansar. Tente novamente em ${fmtTime(wait)}.`);
    const earned = 250 + Math.floor(Math.random() * 251);
    db.prepare('UPDATE players SET cash=cash+?, last_work=? WHERE group_id=? AND user_id=?')
      .run(earned, now(), jid, userId);
    return send(`👷 Expediente concluído!\nVocê recebeu ${money(earned)}.`);
  }

  if (command === 'depositar' || command === 'sacar') {
    const amount = Math.floor(Number(args[0]));
    if (!Number.isFinite(amount) || amount <= 0) return send(`Use: !${command} valor`);
    if (command === 'depositar') {
      if (player.cash < amount) return send('❌ Dinheiro insuficiente na carteira.');
      db.prepare('UPDATE players SET cash=cash-?, bank=bank+? WHERE group_id=? AND user_id=?').run(amount, amount, jid, userId);
    } else {
      if (player.bank < amount) return send('❌ Saldo bancário insuficiente.');
      db.prepare('UPDATE players SET bank=bank-?, cash=cash+? WHERE group_id=? AND user_id=?').run(amount, amount, jid, userId);
    }
    return send(`✅ Operação realizada: ${money(amount)}.`);
  }

  if (command === 'roubar') {
    const mentions = getMentions(msg.message);
    const targetId = mentions.length ? jidToId(mentions[0]) : null;
    if (!targetId) return send('Marque um membro do grupo. Exemplo: !roubar @membro');
    if (targetId === userId) return send('Você não pode roubar a si mesmo.');
    const target = getPlayer(jid, targetId);
    if (!target) return send('A pessoa marcada ainda não criou personagem com !criar.');
    const wait = cooldownRemaining(player.last_rob, ROB_COOLDOWN_MS);
    if (wait) return send(`🚨 Você precisa esperar ${fmtTime(wait)} para tentar outro roubo.`);
    const success = Math.random() < 0.55;
    if (success && target.cash > 0) {
      const stolen = Math.min(target.cash, 100 + Math.floor(Math.random() * 401));
      const tx = db.transaction(() => {
        db.prepare('UPDATE players SET cash=cash-? WHERE group_id=? AND user_id=?').run(stolen, jid, targetId);
        db.prepare('UPDATE players SET cash=cash+?, last_rob=? WHERE group_id=? AND user_id=?').run(stolen, now(), jid, userId);
      });
      tx();
      return send(`🚨 *ROUBO NO BRASIL CITY RP!*\n👤 Assaltante: @${userId}\n🎯 Vítima: @${targetId}\n💰 Valor levado: ${money(stolen)}\n\nAtenção: dinheiro guardado no banco não pode ser roubado.`, [senderJid, mentions[0]]);
    }
    db.prepare('UPDATE players SET last_rob=? WHERE group_id=? AND user_id=?').run(now(), jid, userId);
    return send(`🚔 O roubo contra @${targetId} falhou! A vítima conseguiu escapar.`, [mentions[0]]);
  }

  if (command === 'comprarfazenda') {
    if (player.farm) return send('Você já possui uma fazenda.');
    if (player.bank < FARM_COST) return send(`A fazenda custa ${money(FARM_COST)}. Deposite dinheiro no banco.`);
    db.prepare('UPDATE players SET bank=bank-?, farm=1 WHERE group_id=? AND user_id=?').run(FARM_COST, jid, userId);
    return send(`🌾 Parabéns! Você comprou uma fazenda por ${money(FARM_COST)}.\nUse !plantar milho 2 para comprar sementes e plantar.`);
  }

  if (command === 'fazenda') {
    if (!player.farm) return send(`Você ainda não tem fazenda. Preço: ${money(FARM_COST)}. Use !comprarfazenda.`);
    const crops = db.prepare('SELECT crop, quantity, ready_at FROM crops WHERE group_id=? AND user_id=?').all(jid, userId);
    const cropText = crops.length ? crops.map(c => `• ${c.crop}: ${c.quantity} plantado(s) — ${c.ready_at <= now() ? 'pronto para colher' : 'em crescimento'}`).join('\n') : 'Nenhuma plantação ativa.';
    return send(`🌾 *SUA FAZENDA*\n${cropText}\n🐾 Animais: ${player.animals}\nDigite !estoque para ver produtos colhidos.`);
  }

  if (command === 'plantar') {
    if (!player.farm) return send('Compre uma fazenda primeiro: !comprarfazenda');
    const crop = (args[0] || '').toLowerCase();
    const qty = Math.min(20, Math.max(1, Math.floor(Number(args[1] || 1))));
    const seed = SEEDS[crop];
    if (!seed) return send('Sementes: milho, feijao ou tomate. Exemplo: !plantar milho 2');
    const cost = seed.cost * qty;
    if (player.cash < cost) return send(`Você precisa de ${money(cost)} na carteira para comprar as sementes.`);
    const existing = db.prepare('SELECT * FROM crops WHERE group_id=? AND user_id=? AND crop=?').get(jid, userId, crop);
    const readyAt = now() + seed.duration;
    const tx = db.transaction(() => {
      db.prepare('UPDATE players SET cash=cash-? WHERE group_id=? AND user_id=?').run(cost, jid, userId);
      if (existing) db.prepare('UPDATE crops SET quantity=quantity+?, ready_at=MAX(ready_at, ?) WHERE group_id=? AND user_id=? AND crop=?').run(qty, readyAt, jid, userId, crop);
      else db.prepare('INSERT INTO crops(group_id,user_id,crop,quantity,ready_at) VALUES(?,?,?,?,?)').run(jid, userId, crop, qty, readyAt);
    });
    tx();
    return send(`🌱 Você plantou ${qty} unidade(s) de ${seed.label}.\n⏳ Tempo de crescimento: ${Math.round(seed.duration / 3600000 * 10) / 10} hora(s).`);
  }

  if (command === 'colher') {
    const crops = db.prepare('SELECT * FROM crops WHERE group_id=? AND user_id=? AND ready_at<=?').all(jid, userId, now());
    if (!crops.length) return send('🌱 Ainda não há plantações prontas para colher.');
    const tx = db.transaction(() => {
      for (const c of crops) {
        db.prepare(`INSERT INTO inventory(group_id,user_id,item,quantity) VALUES(?,?,?,?)
          ON CONFLICT(group_id,user_id,item) DO UPDATE SET quantity=quantity+excluded.quantity`)
          .run(jid, userId, c.crop, c.quantity);
        db.prepare('DELETE FROM crops WHERE group_id=? AND user_id=? AND crop=?').run(jid, userId, c.crop);
      }
    });
    tx();
    return send(`🌾 Colheita concluída!\n${crops.map(c => `• ${c.quantity} ${c.crop}`).join('\n')}\nUse !estoque para consultar.`);
  }

  if (command === 'compraranimal') {
    if (!player.farm) return send('Compre uma fazenda primeiro.');
    const kind = (args[0] || '').toLowerCase();
    const animal = ANIMALS[kind];
    if (!animal) return send('Animais disponíveis: galinha, vaca, porco. Exemplo: !compraranimal galinha');
    if (player.cash < animal.cost) return send(`Você precisa de ${money(animal.cost)} na carteira.`);
    db.prepare('UPDATE players SET cash=cash-?, animals=animals+1 WHERE group_id=? AND user_id=?').run(animal.cost, jid, userId);
    db.prepare(`INSERT INTO inventory(group_id,user_id,item,quantity) VALUES(?,?,?,?)
      ON CONFLICT(group_id,user_id,item) DO UPDATE SET quantity=quantity+1`)
      .run(jid, userId, `animal_${kind}`, 1);
    return send(`🐾 Você comprou 1 ${kind} por ${money(animal.cost)}. Use !alimentar para cuidar dos animais.`);
  }

  if (command === 'animais') {
    const animals = db.prepare("SELECT item,quantity FROM inventory WHERE group_id=? AND user_id=? AND item LIKE 'animal_%'").all(jid, userId);
    return send(`🐄 *SEUS ANIMAIS*\n${animals.length ? animals.map(a => `• ${a.item.replace('animal_', '')}: ${a.quantity}`).join('\n') : 'Você ainda não tem animais.'}`);
  }

  if (command === 'alimentar') {
    const animals = db.prepare("SELECT item,quantity FROM inventory WHERE group_id=? AND user_id=? AND item LIKE 'animal_%'").all(jid, userId);
    if (!animals.length) return send('Você não possui animais para alimentar.');
    const feedCost = animals.reduce((sum, a) => sum + (ANIMALS[a.item.replace('animal_', '')]?.feed || 0) * a.quantity, 0);
    if (player.cash < feedCost) return send(`Alimentar todos os animais custa ${money(feedCost)}.`);
    const tx = db.transaction(() => {
      db.prepare('UPDATE players SET cash=cash-? WHERE group_id=? AND user_id=?').run(feedCost, jid, userId);
      for (const a of animals) {
        const kind = a.item.replace('animal_', '');
        const product = ANIMALS[kind].product;
        const amount = ANIMALS[kind].amount * a.quantity;
        db.prepare(`INSERT INTO inventory(group_id,user_id,item,quantity) VALUES(?,?,?,?)
          ON CONFLICT(group_id,user_id,item) DO UPDATE SET quantity=quantity+excluded.quantity`)
          .run(jid, userId, product, amount);
      }
    });
    tx();
    return send(`🌾 Animais alimentados! Produção adicionada ao estoque.\nCusto: ${money(feedCost)}.\nUse !estoque.`);
  }

  if (command === 'estoque') {
    const items = db.prepare('SELECT item,quantity FROM inventory WHERE group_id=? AND user_id=? AND quantity>0').all(jid, userId);
    return send(`📦 *SEU ESTOQUE*\n${items.length ? items.map(i => `• ${i.item}: ${i.quantity}`).join('\n') : 'Estoque vazio.'}`);
  }

  if (command === 'venderproducao') {
    const item = (args[0] || '').toLowerCase();
    const qty = Math.floor(Number(args[1]));
    const price = SEEDS[item]?.sell || ({ ovos: 45, leite: 90, carne: 160 }[item]);
    if (!price || !Number.isFinite(qty) || qty <= 0) return send('Use: !venderproducao produto quantidade\nExemplo: !venderproducao milho 2');
    const stock = db.prepare('SELECT quantity FROM inventory WHERE group_id=? AND user_id=? AND item=?').get(jid, userId, item);
    if (!stock || stock.quantity < qty) return send('Você não tem essa quantidade no estoque.');
    const total = price * qty;
    const tx = db.transaction(() => {
      db.prepare('UPDATE inventory SET quantity=quantity-? WHERE group_id=? AND user_id=? AND item=?').run(qty, jid, userId, item);
      db.prepare('UPDATE players SET cash=cash+? WHERE group_id=? AND user_id=?').run(total, jid, userId);
    });
    tx();
    return send(`🧺 VENDA REALIZADA!\nProduto: ${item}\nQuantidade: ${qty}\nTotal recebido: ${money(total)}.`);
  }

  if (command === 'comprarmineradora') {
    const kind = (args[0] || '').toLowerCase();
    const miner = MINERS[kind];
    if (!miner) return send('Modelos: basica ou avancada. Exemplo: !comprarmineradora basica');
    if (player.bank < miner.cost) return send(`A mineradora custa ${money(miner.cost)}. Guarde o dinheiro no banco.`);
    db.prepare('UPDATE players SET bank=bank-?, miners=miners+1 WHERE group_id=? AND user_id=?').run(miner.cost, jid, userId);
    db.prepare(`INSERT INTO miners(group_id,user_id,kind,quantity,running,last_update)
      VALUES(?,?,?,1,0,?) ON CONFLICT(group_id,user_id,kind)
      DO UPDATE SET quantity=quantity+1`).run(jid, userId, kind, now());
    return send(`⛏️ Mineradora ${miner.label} comprada! Use !ligarmineradora ${kind}.`);
  }

  if (command === 'ligarmineradora' || command === 'desligarmineradora') {
    const kind = (args[0] || 'basica').toLowerCase();
    const miner = db.prepare('SELECT * FROM miners WHERE group_id=? AND user_id=? AND kind=?').get(jid, userId, kind);
    if (!miner) return send('Você não possui esse tipo de mineradora.');
    db.prepare('UPDATE miners SET running=?, last_update=? WHERE group_id=? AND user_id=? AND kind=?')
      .run(command === 'ligarmineradora' ? 1 : 0, now(), jid, userId, kind);
    return send(command === 'ligarmineradora' ? `⚡ Mineradora ${kind} ligada!` : `⏹️ Mineradora ${kind} desligada.`);
  }

  if (command === 'bitcoin') {
    const miners = db.prepare('SELECT * FROM miners WHERE group_id=? AND user_id=?').all(jid, userId);
    let produced = 0;
    const tx = db.transaction(() => {
      for (const m of miners) {
        if (!m.running) continue;
        const rate = MINERS[m.kind].ratePerHour * m.quantity;
        produced += rate * Math.max(0, now() - m.last_update) / 3600000;
        db.prepare('UPDATE miners SET last_update=? WHERE group_id=? AND user_id=? AND kind=?').run(now(), jid, userId, m.kind);
      }
      if (produced > 0) db.prepare('UPDATE players SET btc=btc+? WHERE group_id=? AND user_id=?').run(produced, jid, userId);
    });
    tx();
    const updated = getPlayer(jid, userId);
    return send(`₿ *CARTEIRA DE BITCOIN VIRTUAL*\nSaldo: ${btc(updated.btc)}\nProdução recém-coletada: ${btc(produced)}\nCotação fictícia: 1 BTC = ${money(500000)}\nUse !sacarbtc para converter em dinheiro do jogo.`);
  }

  if (command === 'sacarbtc') {
    // Coleta produção pendente antes do saque.
    const miners = db.prepare('SELECT * FROM miners WHERE group_id=? AND user_id=?').all(jid, userId);
    let produced = 0;
    const tx = db.transaction(() => {
      for (const m of miners) {
        if (!m.running) continue;
        produced += MINERS[m.kind].ratePerHour * m.quantity * Math.max(0, now() - m.last_update) / 3600000;
        db.prepare('UPDATE miners SET last_update=? WHERE group_id=? AND user_id=? AND kind=?').run(now(), jid, userId, m.kind);
      }
      const fresh = getPlayer(jid, userId);
      const totalBtc = fresh.btc + produced;
      const value = Math.floor(totalBtc * 500000);
      if (value > 0) {
        db.prepare('UPDATE players SET btc=0, cash=cash+? WHERE group_id=? AND user_id=?').run(value, jid, userId);
      }
      produced = value;
    });
    tx();
    return send(produced > 0 ? `💸 Saque realizado!\nValor creditado na carteira: ${money(produced)}.\nCotação fictícia do jogo: 1 BTC = R$ 500.000.` : 'Você ainda não tem Bitcoin virtual para sacar.');
  }

  return send('Comando não reconhecido. Digite !menu para ver os comandos.');
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./data/auth_info_V2');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Brasil City RP', 'Chrome', '1.0.0'],
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);
   const pairingPhone = (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, '');
  let pairingCodeRequested = false;

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && !sock.authState.creds.registered && !pairingCodeRequested) {
      if (pairingPhone) {
        pairingCodeRequested = true;

        try {
          const code = await sock.requestPairingCode(pairingPhone);
          console.log(`Código de pareamento do WhatsApp: ${code}`);
        } catch (error) {
          pairingCodeRequested = false;
          console.error('Falha ao solicitar código de pareamento:', error.message);
        }
      } else {
        console.log('Configure WHATSAPP_NUMBER no Railway para gerar o código.');
      }
    }

    if (connection === 'open') {
      console.log('Brasil City RP conectado ao WhatsApp!');
    }

    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;

      if (status !== DisconnectReason.loggedOut) {
        console.log('Conexão encerrada. Reconectando...');
        startBot();
      } else {
        console.log('Sessão do WhatsApp encerrada.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await handleCommand(sock, msg);
      } catch (error) {
        console.error('Erro ao processar comando:', error);
        const jid = msg.key?.remoteJid;
        if (jid?.endsWith('@g.us')) {
          await sock.sendMessage(jid, { text: '⚠️ Ocorreu um erro ao executar o comando. Tente novamente.' });
        }
      }
    }
  });
}

startBot().catch(error => {
  console.error('Falha ao iniciar o bot:', error);
  process.exit(1);
});
