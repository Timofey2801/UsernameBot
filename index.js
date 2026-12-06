require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN || 'YOUR_TOKEN_HERE';

const bot = new Telegraf(BOT_TOKEN);

// Настройки
const DELAY_MS = 2000; // Увеличена задержка для защиты от бана
const MAX_CHECKS_PER_HUNT = 30; // Лимит проверок за один hunt

// Кэш проверенных юзернеймов (чтобы не проверять дважды)
const checkedCache = new Map();

// Состояние охоты (для отмены)
const activeHunts = new Map();

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Проверяет, свободен ли юзернейм через t.me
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

  // Проверяем кэш
  if (checkedCache.has(cleanUsername)) {
    return checkedCache.get(cleanUsername);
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

    let result;
    if (response.status === 404) {
      result = { available: true, reason: 'Свободен', statusCode: 404 };
    } else if (response.status === 200) {
      result = { available: false, reason: 'Занят', statusCode: 200 };
    } else {
      result = { available: false, reason: `Неопределённо (HTTP ${response.status})`, statusCode: response.status };
    }

    // Сохраняем в кэш
    checkedCache.set(cleanUsername, result);
    return result;
  } catch (error) {
    return { available: false, reason: `Ошибка сети: ${error.message}`, statusCode: 0 };
  }
}

// Генерирует варианты юзернеймов
function generateVariants(base, count = 20) {
  const variants = new Set();
  const suffixes = ['_', '__', 'x', 'xx', 'vip', 'pro', 'io', 'lab', 'hub', 'io_', '_x', '_pro', '2024', '2025', 'official', 'real', 'the', 'xyz', 'net', 'xyz_', '_xyz', 'ok', 'zzz', 'qqq', 'aaa'];
  const prefixes = ['x', 'xx', 'i_', 'the_', 'real_', 'official_', 'a_', 'z_', 'q_'];

  // Суффиксы
  for (const suf of suffixes) {
    const v = base + suf;
    if (v.length >= 5 && v.length <= 32) {
      variants.add(v);
    }
    if (variants.size >= count) break;
  }

  // Префиксы
  for (const pre of prefixes) {
    const v = pre + base;
    if (v.length >= 5 && v.length <= 32) {
      variants.add(v);
    }
    if (variants.size >= count) break;
  }

  // Цифры
  for (let i = 1; i <= 99 && variants.size < count * 2; i++) {
    variants.add(base + i);
    variants.add(i + base);
  }

  return Array.from(variants).slice(0, count);
}

// Команда /start
bot.command('start', (ctx) => {
  ctx.reply(
    `🔍 <b>Бот поиска свободных юзернеймов в Telegram</b>\n\n` +
    `Я помогу найти незанятые юзернеймы для регистрации и продажи.\n\n` +
    `<b>Команды:</b>\n` +
    `• /check &lt;юзернейм&gt; — проверить конкретный юзернейм\n` +
    `• /generate &lt;слово&gt; — сгенерировать и проверить варианты\n` +
    `• /hunt — автопоиск редких ников (для продажи)\n` +
    `• /quick — быстрая проверка коротких вариантов\n` +
    `• /stop — остановить текущую охоту\n` +
    `• /help — справка\n\n` +
    `<i>Пример: /check cool_user_2024</i>`,
    { parse_mode: 'HTML' }
  );
});

// Команда /help
bot.command('help', (ctx) => {
  ctx.reply(
    `❓ <b>Справка</b>\n\n` +
    `/check &lt;юзернейм&gt; — проверить, свободен ли юзернейм\n` +
    `/generate &lt;слово&gt; — сгенерировать и проверить варианты\n` +
    `/hunt — автопоиск редких ников (админ, крипто, ии и т.д.)\n` +
    `/quick — быстрая проверка коротких вариантов\n` +
    `/stop — остановить текущую охоту\n\n` +
    `<b>Правила юзернеймов Telegram:</b>\n` +
    `• Минимум 5 символов\n` +
    `• Только латинские буквы, цифры и _\n` +
    `• Без пробелов и спецсимволов\n\n` +
    `⚠️ <i>Проверка через t.me может показывать неточные результаты из-за кэша Telegram.</i>`,
    { parse_mode: 'HTML' }
  );
});

// Команда /check
bot.command('check', async (ctx) => {
  const args = ctx.message.text.split(' ').slice(1);
  if (args.length === 0) {
    ctx.reply('Укажите юзернейм для проверки. Пример: /check cool_user');
    return;
  }

  const username = args[0];
  const msg = await ctx.reply(`🔍 Проверяю @${username}...`, { parse_mode: 'HTML' });

  try {
    const result = await checkUsername(username);

    await ctx.deleteMessage(msg.message_id).catch(() => {});

    if (result.available) {
      await ctx.reply(
        `✅ <b>@${username}</b> — свободен!\n\n` +
        `Можно зарегистрировать в настройках Telegram → Имя пользователя.`,
        { parse_mode: 'HTML' }
      );
    } else {
      await ctx.reply(
        `❌ <b>@${username}</b> — ${result.reason}.`,
        { parse_mode: 'HTML' }
      );
    }
  } catch (error) {
    await ctx.deleteMessage(msg.message_id).catch(() => {});
    await ctx.reply(`❌ Ошибка при проверке: ${error.message}`);
  }
});

// Команда /generate
bot.command('generate', async (ctx) => {
  const args = ctx.message.text.split(' ').slice(1);
  if (args.length === 0) {
    ctx.reply('Укажите слово для генерации. Пример: /generate coolname');
    return;
  }

  const base = args[0];

  if (!/^[a-zA-Z0-9_]+$/.test(base)) {
    ctx.reply('Слово должно содержать только латинские буквы, цифры и _.');
    return;
  }

  const variants = generateVariants(base, 12);

  const status = await ctx.reply(
    `🔍 Генерирую варианты для <b>${base}</b> (${variants.length} шт.)...`,
    { parse_mode: 'HTML' }
  );

  const available = [];
  const taken = [];

  try {
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      await ctx.editMessageText(
        `🔍 Проверяю <b>${i + 1}/${variants.length}</b>: @${v}`,
        { parse_mode: 'HTML' }
      );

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
  } catch (error) {
    await ctx.deleteMessage(status.message_id).catch(() => {});
    await ctx.reply(`❌ Ошибка при генерации: ${error.message}`);
    return;
  }

  await ctx.deleteMessage(status.message_id).catch(() => {});

  let replyText = `📊 <b>Результаты для "${base}":</b>\n\n`;

  if (available.length > 0) {
    replyText += `✅ <b>Свободны (${available.length}):</b>\n`;
    available.forEach(v => replyText += `• @${v}\n`);
    replyText += `\n`;
  }

  if (taken.length > 0) {
    replyText += `❌ Занятые (${taken.length}): ${taken.map(v => `@${v}`).join(', ')}\n\n`;
  }

  if (available.length === 0) {
    replyText += 'К сожалению, все варианты заняты. Попробуйте другое слово.';
  }

  replyText += `\n⚠️ <i>Проверка через t.me может показывать неточные результаты.</i>`;

  ctx.reply(replyText, { parse_mode: 'HTML' });
});

// Команда /hunt — автопоиск редких юзернеймов для продажи
bot.command('hunt', async (ctx) => {
  const userId = ctx.from.id;

  // Проверяем, не идёт ли уже охота для этого пользователя
  if (activeHunts.has(userId)) {
    ctx.reply('⚠️ Охота уже запущена! Дождитесь завершения или используйте /stop.');
    return;
  }

  activeHunts.set(userId, true);

  const msg = await ctx.reply(
    `🔎 <b>Запуск охоты за редкими юзернеймами...</b>\n\n` +
    `Проверяю популярные слова и варианты...\n` +
    `Прогресс: 0%`,
    { parse_mode: 'HTML' }
  );

  const found = [];
  const tried = new Set();
  const rareWords = [
    'admin', 'owner', 'founder', 'ceo', 'director',
    'crypto', 'bitcoin', 'ethereum', 'nft', 'web3', 'defi', 'token', 'coin',
    'ai', 'gpt', 'chatgpt', 'openai', 'claude', 'gemini', 'grok', 'llama',
    'elon', 'musk', 'zuck', 'bezos', 'jobs', 'gates',
    'google', 'apple', 'microsoft', 'amazon', 'meta', 'tesla',
    'pro', 'vip', 'hub', 'lab', 'io', 'xyz', 'net', 'org',
    'best', 'top', 'new', 'live', 'free', 'buy', 'sell',
    'game', 'play', 'win', 'bet', 'casino', 'poker',
    'music', 'video', 'photo', 'art', 'design', 'studio',
    'bank', 'money', 'cash', 'pay', 'finance', 'trade'
  ];

  const suffixes = ['_', '__', 'x', 'xx', 'vip', 'pro', 'io', 'hub', '_x', '_pro', '2024', '2025', 'official', 'real', 'the', 'xyz', 'net', 'ok', 'qqq', 'aaa'];
  let checked = 0;
  let total = rareWords.length * (1 + suffixes.length);

  let huntStopped = false;

  // Регистрируем обработчик остановки для этой сессии
  const stopHandler = () => { huntStopped = true; };
  // Мы будем проверять флаг через activeHunts

  try {
    for (const base of rareWords) {
      if (!activeHunts.has(userId)) {
        huntStopped = true;
        break;
      }

      if (!tried.has(base)) {
        tried.add(base);
        checked++;
        const result = await checkUsername(base);
        if (result.available) {
          found.push({ username: base, reason: 'Редкое слово' });
        }
      }

      if (checked >= MAX_CHECKS_PER_HUNT) break;

      let suffixIndex = 0;
      for (const suf of suffixes) {
        if (!activeHunts.has(userId)) {
          huntStopped = true;
          break;
        }

        const v = base + suf;
        if (v.length >= 5 && v.length <= 32 && !tried.has(v)) {
          tried.add(v);
          checked++;
          const result = await checkUsername(v);
          if (result.available) {
            found.push({ username: v, reason: `Суффикс: ${suf}` });
          }
        }

        if (checked >= MAX_CHECKS_PER_HUNT) break;

        // Обновляем прогресс каждые 5 проверок
        if (checked % 5 === 0) {
          try {
            await ctx.editMessageText(
              `🔎 <b>Охота за редкими юзернеймами...</b>\n\n` +
              `Прогресс: ${Math.round((checked / total) * 100)}%\n` +
              `Проверено: ${checked}/${total}\n` +
              `Найдено свободных: ${found.length}`,
              { parse_mode: 'HTML' }
            );
          } catch (e) {
            // Игнорируем ошибки редактирования сообщения
          }
        }

        if (suffixIndex < suffixes.length - 1) {
          await sleep(DELAY_MS);
        }
        suffixIndex++;
      }

      if (checked >= MAX_CHECKS_PER_HUNT) break;
    }
  } catch (error) {
    await ctx.deleteMessage(msg.message_id).catch(() => {});
    await ctx.reply(`❌ Ошибка при охоте: ${error.message}`);
    activeHunts.delete(userId);
    return;
  }

  activeHunts.delete(userId);

  await ctx.deleteMessage(msg.message_id).catch(() => {});

  let replyText = huntStopped
    ? `⏹️ <b>Охота остановлена пользователем.</b>\n\n`
    : `🎯 <b>Охота завершена!</b>\n\n`;

  replyText += `Проверено: ${checked} вариантов\n`;
  replyText += `Найдено свободных: ${found.length}\n\n`;

  if (found.length > 0) {
    replyText += `✅ <b>Свободные юзернеймы:</b>\n`;
    found.forEach(item => {
      replyText += `• <code>@${item.username}</code> — ${item.reason}\n`;
    });
    replyText += `\n💡 <i>Сохраняйте найденные ники мгновенно!</i>`;
  } else {
    replyText += `К сожалению, все проверенные варианты заняты.`;
  }

  replyText += `\n⚠️ <i>Все проверяется через t.me. Рекомендуется сохранять найденные ники мгновенно.</i>`;

  ctx.reply(replyText, { parse_mode: 'HTML' });
});

// Команда /stop — остановить охоту
bot.command('stop', (ctx) => {
  const userId = ctx.from.id;
  if (activeHunts.has(userId)) {
    activeHunts.delete(userId);
    ctx.reply('⏹️ Охота будет остановлена после завершения текущей проверки.');
  } else {
    ctx.reply('ℹ️ Активной охоты нет.');
  }
});

// Команда /quick — быстрая проверка коротких юзернеймов
bot.command('quick', async (ctx) => {
  const msg = await ctx.reply(
    `⚡ <b>Быстрая проверка коротких юзернеймов...</b>\n\n` +
    `Генерирую комбинации...`,
    { parse_mode: 'HTML' }
  );

  const found = [];
  const tried = new Set();
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const suffixes = ['_', '__', 'x', '2024', 'pro', 'io', 'vip', 'hub', 'lab', 'net'];
  let checked = 0;

  try {
    for (const letter of letters) {
      if (checked >= 20) break;

      for (const suf of suffixes) {
        if (checked >= 20) break;

        const v = letter + suf;
        if (v.length >= 5 && v.length <= 32 && !tried.has(v)) {
          tried.add(v);
          checked++;
          const result = await checkUsername(v);
          if (result.available) {
            found.push({ username: v, reason: 'Короткий вариант' });
          }

          if (checked < 20) {
            await sleep(DELAY_MS);
          }
        }
      }
    }
  } catch (error) {
    await ctx.deleteMessage(msg.message_id).catch(() => {});
    await ctx.reply(`❌ Ошибка при быстрой проверке: ${error.message}`);
    return;
  }

  await ctx.deleteMessage(msg.message_id).catch(() => {});

  let replyText = `⚡ <b>Быстрая выдача:</b>\n\n`;
  replyText += `Проверено: ${checked} вариантов\n`;
  replyText += `Найдено свободных: ${found.length}\n\n`;

  if (found.length > 0) {
    replyText += `✅ <b>Свободные:</b>\n`;
    found.forEach(item => {
      replyText += `• <code>@${item.username}</code>\n`;
    });
  } else {
    replyText += `Короткие ники заняты. Пробуйте /hunt`;
  }

  ctx.reply(replyText, { parse_mode: 'HTML' });
});

// Обработка любых текстовых сообщений
bot.on('text', (ctx) => {
  ctx.reply('Используйте команды: /check, /generate, /hunt, /quick, /stop или /help', { parse_mode: 'HTML' });
});

// Обработка ошибок
bot.catch((err) => {
  console.error('Ошибка бота:', err);
});

// Запуск бота
bot.launch()
  .then(() => console.log('✅ Бот запущен и готов к работе!'))
  .catch((err) => console.error('❌ Ошибка запуска бота:', err));

// Корректное завершение
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
