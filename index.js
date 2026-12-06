require('dotenv').config();
const { Telegraf } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN || 'YOUR_TOKEN_HERE';

const bot = new Telegraf(BOT_TOKEN);

const DELAY_MS = 1500;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function checkUsername(username) {
  const cleanUsername = username.replace(/^@/, '').trim();
  if (!cleanUsername) {
    return { available: false, reason: 'Пустой юзернейм', statusCode: 0 };
  }

  if (cleanUsername.length < 5) {
    return { available: false, reason: 'Слишком короткий (минимум 5 символов)', statusCode: 0 };
  }

  if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
    return { available: false, reason: 'Недопустимые символы (только a-z, 0-9, _)', statusCode: 0 };
  }

  try {
    const url = `https://t.me/${cleanUsername}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      redirect: 'manual',
    });

    if (response.status === 404) {
      return { available: true, reason: 'Свободен', statusCode: 404 };
    }

    if (response.status === 200) {
      return { available: false, reason: 'Занят', statusCode: 200 };
    }

    return { available: false, reason: `Неопределённо (HTTP ${response.status})`, statusCode: response.status };
  } catch (error) {
    return { available: false, reason: `Ошибка сети: ${error.message}`, statusCode: 0 };
  }
}

function generateVariants(base, count = 10) {
  const variants = new Set();
  const suffixes = ['_', '__', 'x', 'xx', 'vip', 'pro', 'io', 'lab', 'hub', 'io_', '_x', '_pro'];
  const prefixes = ['x', 'xx', 'i_', 'the_', 'real_', 'official_'];

  for (const suf of suffixes) {
    variants.add(base + suf);
    if (variants.size >= count) break;
  }

  for (const pre of prefixes) {
    variants.add(pre + base);
    if (variants.size >= count) break;
  }

  for (let i = 1; i <= 20 && variants.size < count * 2; i++) {
    variants.add(base + i);
    variants.add(i + base);
  }

  return Array.from(variants).slice(0, count);
}

bot.command('start', (ctx) => {
  ctx.reply(
    `🔍 Бот поиска свободных юзернеймов в Telegram\n\n` +
    `Я помогу найти незанятые юзернеймы.\n\n` +
    `Команды:\n` +
    `• /check &lt;юзернейм&gt; — проверить конкретный юзернейм\n` +
    `• /generate &lt;слово&gt; — сгенерировать варианты\n` +
    `• /help — справка\n\n` +
    `Пример: /check cool_user_2024`,
    { parse_mode: 'HTML' }
  );
});

bot.command('help', (ctx) => {
  ctx.reply(
    `❓ Справка\n\n` +
    `/check &lt;юзернейм&gt; — проверить, свободен ли юзернейм\n` +
    `/generate &lt;слово&gt; — сгенерировать и проверить варианты\n\n` +
    `Правила Telegram:\n` +
    `• Минимум 5 символов\n` +
    `• Только a-z, 0-9, _\n` +
    `• Без пробелов\n\n` +
    `⚠️ Проверка через t.me может показывать неточные результаты.`,
    { parse_mode: 'HTML' }
  );
});

bot.command('check', async (ctx) => {
  const args = ctx.message.text.split(' ').slice(1);
  if (args.length === 0) {
    ctx.reply('Укажите юзернейм. Пример: /check cool_user');
    return;
  }

  const username = args[0];
  const msg = await ctx.reply(`🔍 Проверяю @${username}...`, { parse_mode: 'HTML' });

  const result = await checkUsername(username);

  if (result.available) {
    await ctx.deleteMessage(msg.message_id).catch(() => {});
    await ctx.reply(`✅ @${username} — свободен!`, { parse_mode: 'HTML' });
  } else {
    await ctx.deleteMessage(msg.message_id).catch(() => {});
    await ctx.reply(`❌ @${username} — ${result.reason}.`, { parse_mode: 'HTML' });
  }
});

bot.command('generate', async (ctx) => {
  const args = ctx.message.text.split(' ').slice(1);
  if (args.length === 0) {
    ctx.reply('Укажите слово. Пример: /generate coolname');
    return;
  }

  const base = args[0];
  const variants = generateVariants(base, 8);

  if (!/^[a-zA-Z0-9_]+$/.test(base)) {
    ctx.reply('Слово должно содержать только латинские буквы, цифры и _.');
    return;
  }

  const status = await ctx.reply(`🔍 Генерирую варианты для ${base}...`, { parse_mode: 'HTML' });

  const available = [];
  const taken = [];

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    await ctx.editMessageText(`🔍 Проверяю ${i + 1}/${variants.length}: @${v}`, { parse_mode: 'HTML' });

    const result = await checkUsername(v);
    if (result.available) {
      available.push(v);
    } else {
      taken.push(v);
    }

    if (i < variants.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  await ctx.deleteMessage(status.message_id).catch(() => {});

  let replyText = `📊 Результаты для "${base}":`;

  if (available.length > 0) {
    replyText += `\n\n✅ Свободны:\n${available.map(v => `• @${v}`).join('\n')}`;
  }

  if (taken.length > 0) {
    replyText += `\n\n❌ Занятые: ${taken.map(v => `@${v}`).join(', ')}`;
  }

  if (available.length === 0) {
    replyText += '\n\nВсе варианты заняты.';
  }

  ctx.reply(replyText, { parse_mode: 'HTML' });
});

bot.on('text', (ctx) => {
  ctx.reply('Команды: /check &lt;юзернейм&gt; или /generate &lt;слово&gt;\n/start — приветствие', { parse_mode: 'HTML' });
});

bot.catch((err) => {
  console.error('Ошибка:', err);
});

bot.launch()
  .then(() => console.log('Бот запущен'))
  .catch((err) => console.error('Ошибка запуска:', err));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
// Команда /hunt — автопоиск редких юзернеймов для продажи
bot.command('hunt', async (ctx) => {
  const msg = await ctx.reply(`🔎 Запуск охоты за редкими юзернеймами...`, { parse_mode: 'HTML' });

  const found = [];
  const tried = new Set();
  const rareWords = ['admin', 'owner', 'founder', 'ceo', 'crypto', 'bitcoin', 'nft', 'web3', 'ai', 'gpt', 'chatgpt', 'elon', 'musk', 'google'];

  for (const base of rareWords) {
    if (!tried.has(base)) {
      tried.add(base);
      const result = await checkUsername(base);
      if (result.available) {
        found.push({ username: base, reason: 'Редкое слово само по себе' });
      }
    }

    const suffixes = ['_', '__', 'x', 'xx', 'vip', 'pro', 'io', 'hub', '_x', '_pro', '2024', '2025', 'official', 'real'];
    for (const suf of suffixes) {
      const v = base + suf;
      if (v.length >= 5 && !tried.has(v)) {
        tried.add(v);
        const result = await checkUsername(v);
        if (result.available) {
          found.push({ username: v, reason: `Суффикс: ${suf}` });
        }
      }
    }
  }

  await ctx.deleteMessage(msg.message_id).catch(() => {});

  let replyText = `🎯 <b>Результаты охоты:</b>\n\n`;

  if (found.length > 0) {
    replyText += `✅ Найдено свободных: <b>${found.length}</b>\n\n`;
    found.forEach(item => {
      replyText += `• <code>@${item.username}</code> — ${item.reason}\n`;
    });
  } else {
    replyText += `К сожалению, все варианты заняты. Попробуйте другие слова.`;
  }

  replyText += `\n⚠️ <i>Все проверяется через t.me. Рекомендуется сохранять найденные ники мгновенно.</i>`;

  ctx.reply(replyText, { parse_mode: 'HTML' });
});

// Быстрая проверка коротких юзернеймов
bot.command('quick', async (ctx) => {
  const msg = await ctx.reply(`⚡ Быстрая охот коротких юзернеймов...`, { parse_mode: 'HTML' });

  const found = [];
  const tried = new Set();
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const prefixes = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'];

  for (const letter of prefixes.slice(0, 5)) {
    const suffixes = ['_', '__', 'x', '2024', 'pro', 'io', 'vip'];
    for (const suf of suffixes) {
      const v = letter + suf + 'user';
      if (v.length >= 5 && !tried.has(v)) {
        tried.add(v);
        const result = await checkUsername(v);
        if (result.available) {
          found.push({ username: v, reason: `Быстрый вариант` });
        }
      }
    }
  }

  await ctx.deleteMessage(msg.message_id).catch(() => {});

  let replyText = `⚡ <b>Быстрая выдача:</b>\n\n`;

  if (found.length > 0) {
    replyText += `✅ Найдено: <b>${found.length}</b>\n\n`;
    found.forEach(item => {
      replyText += `• <code>@${item.username}</code>\n`;
    });
  } else {
    replyText += `Короткие ники заняты. Пробуйте /hunt`;
  }

  ctx.reply(replyText, { parse_mode: 'HTML' });
});
