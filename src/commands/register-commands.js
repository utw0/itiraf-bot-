require('dotenv').config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const commands = [
  new SlashCommandBuilder()
    .setName('itiraf-panel')
    .setDescription('Sunucuda bir itiraf paneli kurar (butonlar ve açıklama).')
    .toJSON()
];

(async () => {
  try {
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

    if (!process.env.CLIENT_ID || !process.env.GUILD_ID) {
      throw new Error('CLIENT_ID veya GUILD_ID eksik (.env dosyasını kontrol edin)');
    }

    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );

    console.log('✅ Komutlar kayıt edildi.');
  } catch (err) {
    console.error('❌ Komut kayıt hatası:', err);
    process.exit(1);
  }
})();
