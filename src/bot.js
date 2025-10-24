require('dotenv').config();
const { Client, GatewayIntentBits, Partials, Collection, ChannelType, PermissionsBitField, ActivityType } = require('discord.js');
const path = require('path');
const fs = require('fs');

const { ensureDb } = require('./lib/db');
const { handleInteraction } = require('./lib/interaction-handler');

ensureDb();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction]
});

client.commands = new Collection();

client.once('clientReady', async () => {
  console.log(`✅ Giriş yapıldı: ${client.user.tag}`);

  const raw = 'luhux was here | luhux1337 | ertununannesi';
  const statuses = raw.split('|').map(s => s.trim()).filter(Boolean);
  if (statuses.length === 0) statuses.push('luhux was here');

  let i = 0;
  const fmt = (s) => s
    .replace(/\{guilds\}/g, String(client.guilds.cache.size))
    .replace(/\{users\}/g, String(client.users.cache.size));

  const setNextPresence = () => {
    const text = fmt(statuses[i % statuses.length]);
    client.user.setPresence({
      activities: [{ name: text, type: ActivityType.Playing }],
      status: 'idle'
    });
    i++;
  };

  setNextPresence();
  setInterval(setNextPresence, 30_000);
});

client.on('interactionCreate', (interaction) => handleInteraction(interaction, client));

client.login(process.env.DISCORD_TOKEN).catch((e) => {
  console.error('❌ Bot token ile giriş yapılamadı:', e.message);
  process.exit(1);
});
