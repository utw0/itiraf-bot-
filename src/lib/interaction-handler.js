const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits, ChannelType, StringSelectMenuBuilder } = require('discord.js');
const { createConfession, setConfessionLogMessage, getConfessionByLogMessage, approveConfession, rejectConfession, getConfessionById, upsertVote, getVoteSummary, setConfessionThread } = require('./db');
const { renderConfessionImage, renderPanelImage } = require('./render');

const IDS = {
  openAnon: 'itiraf_open_anon',
  openPublic: 'itiraf_open_public',
  modal: 'itiraf_modal',
  modalText: 'itiraf_text',
  approve: 'itiraf_approve',
  reject: 'itiraf_reject',
  like: 'itiraf_like',
  dislike: 'itiraf_dislike',
  category: 'itiraf_category',
  report: 'itiraf_report',
  reportModal: 'itiraf_report_modal',
  reportReason: 'itiraf_report_reason',
  comment: 'itiraf_comment',
  commentModal: 'itiraf_comment_modal',
  commentText: 'itiraf_comment_text',
  chooseChannel: 'itiraf_choose_channel',         
  channelSelect: 'itiraf_channel_select'         
};

async function handleInteraction(interaction, client) {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'itiraf-panel') return createPanel(interaction);
    }

    if (interaction.isButton()) {
      const id = interaction.customId;
      if (id === IDS.openAnon || id === IDS.openPublic) return showCategorySelect(interaction, id === IDS.openAnon);
      if (id.startsWith(IDS.approve)) return handleApprove(interaction);
      if (id.startsWith(IDS.reject)) return handleReject(interaction);
      if (id.startsWith(IDS.like)) return handleVote(interaction, 1);
      if (id.startsWith(IDS.dislike)) return handleVote(interaction, -1);
      if (id.startsWith(IDS.report)) return openReportModal(interaction);
      if (id.startsWith(IDS.comment)) return openCommentModal(interaction);
      if (id.startsWith(IDS.chooseChannel)) return openChannelSelect(interaction); 
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId.startsWith(IDS.category)) return handleCategoryPicked(interaction);
      if (interaction.customId.startsWith(IDS.channelSelect)) return handleChannelSelect(interaction); // YENİ
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith(IDS.modal)) return submitConfession(interaction);
      if (interaction.customId.startsWith(IDS.reportModal)) return submitReport(interaction);
      if (interaction.customId.startsWith(IDS.commentModal)) return submitComment(interaction);
    }
  } catch (err) {
    console.error('Interaction error', err);
    if (interaction.deferred || interaction.replied)
      await interaction.followUp({ content: 'Bir hata oluştu.' }).catch(()=>{});
    else
      await interaction.reply({ content: 'Bir hata oluştu.', ephemeral: true }).catch(()=>{});
  }
}

async function createPanel(interaction) {
  if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
    return interaction.reply({ content: 'Bu komutu kullanmak için yetkin yok.', ephemeral: true });
  }

  await interaction.deferReply();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(IDS.openAnon).setLabel('Anonim İtiraf').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(IDS.openPublic).setLabel('Açık İtiraf').setStyle(ButtonStyle.Primary)
  );

  let file;
  try {
    const guildIcon = interaction.guild.iconURL({ extension: 'png', size: 256 }) || null;
    const buffer = await renderPanelImage({
      guildName: interaction.guild.name,
      gameTitle: process.env.GAME_TITLE || 'İtiraf Paneli',
      accent: process.env.GAME_ACCENT || '#5865F2',
      guildIcon
    });
    if (buffer && Buffer.isBuffer(buffer)) {
      file = { attachment: buffer, name: 'itiraf-panel.png' };
    }
  } catch (e) {
    console.warn('Panel render başarısız:', e.message);
  }

  const payload = { components: [row] };
  if (file) {
    payload.files = [file]; 
  } else {
    payload.content = 'İtiraf göndermek için aşağıdaki butonları kullanın. Anonim veya açık paylaşabilirsiniz.';
  }

  await interaction.editReply(payload);
}

async function showCategorySelect(interaction, anonymous) {
  const raw = process.env.CONFESSION_CATEGORIES || 'ask|Aşk/İlişkiler,oyun|Oyun,okul|Okul/Üni,gundem|Gündem,gunluk|Günlük,other|Diğer';
  const options = raw.split(',').map(x => x.trim()).filter(Boolean).map(item => {
    const [value, label] = item.split('|');
    return { label: (label || value).slice(0, 100), value: value.slice(0, 100) };
  }).slice(0, 25);

  const select = new StringSelectMenuBuilder()
    .setCustomId(`${IDS.category}:${anonymous ? '1' : '0'}`)
    .setPlaceholder('Kategori seçiniz')
    .addOptions(options)
    .setMinValues(1)
    .setMaxValues(1);

  const row = new ActionRowBuilder().addComponents(select);

  return interaction.reply({
    ephemeral: true,
    content: 'Lütfen bir kategori seçin:',
    components: [row]
  });
}

async function handleCategoryPicked(interaction) {
  const [, flag] = interaction.customId.split(':');
  const anonymous = flag === '1';
  const category = interaction.values?.[0] || 'other';
  return openModalWithCategory(interaction, anonymous, category);
}

async function openModalWithCategory(interaction, anonymous, category) {
  const modal = new ModalBuilder()
    .setTitle(anonymous ? 'Anonim İtiraf' : 'Açık İtiraf')
    .setCustomId(`${IDS.modal}:${anonymous ? '1' : '0'}:${encodeURIComponent(category)}`);

  const input = new TextInputBuilder()
    .setCustomId(IDS.modalText)
    .setLabel('İtirafını yaz')
    .setMaxLength(1000)
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function openModal(interaction, anonymous) {
  const modal = new ModalBuilder()
    .setTitle(anonymous ? 'Anonim İtiraf' : 'Açık İtiraf')
    .setCustomId(`${IDS.modal}:${anonymous ? '1' : '0'}`);
  const input = new TextInputBuilder()
    .setCustomId(IDS.modalText)
    .setLabel('İtirafını yaz')
    .setMaxLength(1000)
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function submitConfession(interaction) {
  await interaction.deferReply({ ephemeral: true });

  try {
    const parts = interaction.customId.split(':');
    const anonymous = parts[1] === '1';
    const category = parts[2] ? decodeURIComponent(parts[2]) : null;

    const text = interaction.fields.getTextInputValue(IDS.modalText)?.trim();
    if (!text || text.length < 5) {
      return interaction.editReply({ content: 'Metin çok kısa. Lütfen biraz daha detay ver.' });
    }

    const guildId = interaction.guild?.id || interaction.guildId;
    if (!guildId) {
      return interaction.editReply({ content: 'Bu komut sadece sunucuda kullanılabilir.' });
    }

    let conf;
    try {
      conf = await createConfession({
        text,
        anonymous,
        author_id: interaction.user.id,
        guild_id: guildId,
        guildId,             
        category: category || null
      });
    } catch (e) {
      console.error('createConfession hata:', e);
      return interaction.editReply({ content: 'Kayıt oluşturulamadı. Lütfen tekrar deneyin.' });
    }

    const logChannelId = process.env.CONFESSION_LOG_CHANNEL_ID;
    if (!logChannelId) {
      await interaction.editReply({ content: `Gönderin alındı (ID: #${conf.id}) ancak log kanalı ayarlı değil.` });
      return;
    }
    const logCh = await interaction.client.channels.fetch(logChannelId).catch(() => null);
    if (!logCh) {
      await interaction.editReply({ content: `Gönderin alındı (ID: #${conf.id}) ancak log kanalı bulunamadı.` });
      return;
    }

    let modFile;
    try {
      const avatar = anonymous
        ? 'https://avatars.githubusercontent.com/u/583231?v=4'
        : (interaction.user.displayAvatarURL({ extension: 'png', size: 128 }) || 'https://avatars.githubusercontent.com/u/583231?v=4');

      const buffer = await renderConfessionImage({
        text,
        authorTag: anonymous ? 'Anonim' : interaction.user.tag,
        avatarUrl: avatar,
        anonymous,
        category
      });
      if (buffer && Buffer.isBuffer(buffer)) {
        modFile = { attachment: buffer, name: `itiraf-${conf.id}.png` };
      }
    } catch (e) {
      console.warn('Mod önizleme render başarısız:', e.message);
    }

    const modRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${IDS.approve}:${conf.id}`).setLabel('Onayla').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${IDS.reject}:${conf.id}`).setLabel('Reddet').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`${IDS.chooseChannel}:${conf.id}`).setLabel('Kanal Seçerek Onayla').setStyle(ButtonStyle.Primary) 
    );

    const modContent = [
      `Yeni itiraf beklemede • ID: ${conf.id}`,
      category ? `Kategori: ${category}` : null,
      anonymous ? 'Gönderen: Anonim' : `Gönderen: ${interaction.user.tag} (${interaction.user.id})`
    ].filter(Boolean).join('\n');

    const logPayload = { content: modContent, components: [modRow] };
    if (modFile) logPayload.files = [modFile];

    const logMsg = await logCh.send(logPayload);
    try { await setConfessionLogMessage(conf.id, logMsg.id); } catch {}

    await interaction.editReply({ content: `İtirafın alındı! Moderasyon onayı sonrası paylaşılacak. (ID: #${conf.id})` });
  } catch (err) {
    console.error('submitConfession hata:', err);
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: 'Bir hata oluştu (modal gönderimi).' }).catch(()=>{});
    } else {
      await interaction.reply({ content: 'Bir hata oluştu (modal gönderimi).', ephemeral: true }).catch(()=>{});
    }
  }
}


async function openReportModal(interaction) {
  const id = interaction.customId; 
  const confessionId = id.split(':')[1];
  if (!confessionId) {
    return interaction.reply({ ephemeral: true, content: 'Geçersiz rapor isteği.' });
  }

  const modal = new ModalBuilder()
    .setTitle('İtirafı Rapor Et')
    .setCustomId(`${IDS.reportModal}:${confessionId}`);

  const reason = new TextInputBuilder()
    .setCustomId(IDS.reportReason)
    .setLabel('Rapor nedeni')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(500);

  modal.addComponents(new ActionRowBuilder().addComponents(reason));
  await interaction.showModal(modal);
}

async function submitReport(interaction) {
  const parts = interaction.customId.split(':'); 
  const confessionId = parts[1];
  const reason = interaction.fields.getTextInputValue(IDS.reportReason);

  const channelId = process.env.REPORT_CHANNEL_ID;
  if (!channelId) {
    await interaction.reply({ ephemeral: true, content: 'Rapor kanalı ayarlanmamış. (REPORT_CHANNEL_ID)' });
    return;
  }

  const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    await interaction.reply({ ephemeral: true, content: 'Rapor kanalı bulunamadı.' });
    return;
  }

  let details;
  try {
    details = await getConfessionById(confessionId);
  } catch {}

  const reporter = `${interaction.user.tag} (${interaction.user.id})`;
  const lines = [
    `**İtiraf Raporu**`,
    `• İtiraf ID: ${confessionId}`,
    details?.text ? `• Metin: ${details.text.slice(0, 200)}${details.text.length > 200 ? '…' : ''}` : null,
    `• Bildiren: ${reporter}`,
    `• Neden: ${reason}`
  ].filter(Boolean);

  await channel.send({ content: lines.join('\n') }).catch(() => {});
  await interaction.reply({ ephemeral: true, content: 'Raporun moderatörlere iletildi.' });
}

function buildPublicComponents(confessionId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${IDS.like}:${confessionId}`).setLabel('Beğen 👍').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${IDS.dislike}:${confessionId}`).setLabel('Beğenme 👎').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${IDS.comment}:${confessionId}`).setLabel('Yorum Yap 💬').setStyle(ButtonStyle.Primary), 
    new ButtonBuilder().setCustomId(`${IDS.report}:${confessionId}`).setLabel('Raporla 🚩').setStyle(ButtonStyle.Danger)
  );
}

async function handleApprove(interaction) {
  const modRoleId = process.env.MOD_ROLE_ID;
  if (modRoleId && !interaction.member.roles.cache.has(modRoleId)) {
    return interaction.reply({ content: 'Bu işlemi yapmaya yetkin yok.', ephemeral: true });
  }
  await interaction.deferReply({ ephemeral: true });

  const confessionId = Number(interaction.customId.split(':')[1]);
  const data = getConfessionById(confessionId);
  if (!data) return interaction.editReply({ content: 'Kayıt bulunamadı.' });

  const channelId = process.env.CONFESSION_CHANNEL_ID;
  let channel = interaction.guild.channels.cache.get(channelId);
  if (!channel) channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) {
    return interaction.editReply({ content: 'İtiraf kanalı bulunamadı.' });
  }

  const author = data.author_id ? await interaction.guild.members.fetch(data.author_id).catch(()=>null) : null;
  let pubFile;
  try {
    const avatar = data.anonymous
      ? 'https://avatars.githubusercontent.com/u/583231?v=4'
      : (author ? (author.user.displayAvatarURL({ extension: 'png', size: 128 }) || 'https://avatars.githubusercontent.com/u/583231?v=4') : 'https://avatars.githubusercontent.com/u/583231?v=4');
    const buffer = await renderConfessionImage({
      text: data.text,
      authorTag: data.anonymous ? 'Anonim' : (author ? author.user.tag : 'Bilinmiyor'),
      avatarUrl: avatar,
      anonymous: !!data.anonymous,
      category: data.category || null
    });
    pubFile = { attachment: buffer, name: 'itiraf.png' };
  } catch (e) {
    console.warn('Yayın render başarısız, metinle gönderilecek:', e.message);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${IDS.like}:${confessionId}`).setLabel('Beğen 👍').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${IDS.dislike}:${confessionId}`).setLabel('Beğenme 👎').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${IDS.comment}:${confessionId}`).setLabel('Yorum Yap 💬').setStyle(ButtonStyle.Primary), 
    new ButtonBuilder().setCustomId(`${IDS.report}:${confessionId}`).setLabel('Raporla 🚩').setStyle(ButtonStyle.Danger)
  );

  const header = `# İtiraf #${confessionId}${data.category ? ` • 🏷️ ${data.category}` : ''}`;
  const pubPayload = { content: header, components: [row] };
  if (pubFile && Buffer.isBuffer(pubFile.attachment)) pubPayload.files = [pubFile];
  else pubPayload.content += `\n\n${data.text}`;

  const sent = await channel.send(pubPayload);
  approveConfession(confessionId, sent.id);

  await markLogStatus(interaction.guild, data, 'approved', interaction.user, sent.url).catch(()=>{});
  await interaction.editReply({ content: 'İtiraf yayınlandı.' });
}

async function handleReject(interaction) {
  const modRoleId = process.env.MOD_ROLE_ID;
  if (modRoleId && !interaction.member.roles.cache.has(modRoleId)) {
    return interaction.reply({ content: 'Bu işlemi yapmaya yetkin yok.', ephemeral: true });
  }
  await interaction.deferReply({ ephemeral: true });
  const confessionId = Number(interaction.customId.split(':')[1]);
  const data = getConfessionById(confessionId);
  if (!data) return interaction.reply({ content: 'Kayıt bulunamadı.', ephemeral: true });
  rejectConfession(confessionId);
  await markLogStatus(interaction.guild, data, 'rejected', interaction.user, null).catch(()=>{});
  await interaction.editReply({ content: 'İtiraf reddedildi.' });
}

async function handleVote(interaction, value) {
  const confessionId = Number(interaction.customId.split(':')[1]);
  const data = getConfessionById(confessionId);
  if (!data || data.status !== 'approved') return interaction.reply({ content: 'Geçersiz.', ephemeral: true });

  upsertVote(confessionId, interaction.user.id, value);
  const sum = getVoteSummary(confessionId);
  try {
    if (data.published_message_id) {
      const channelId = process.env.CONFESSION_CHANNEL_ID;
      const channel = interaction.guild.channels.cache.get(channelId);
      if (channel) {
        const msg = await channel.messages.fetch(data.published_message_id).catch(() => null);
        if (msg) {
          const newContent = `# İtiraf #${confessionId}  |  👍 ${sum.up}  |  👎 ${sum.down}`;
          if (msg.editable) await msg.edit({ content: newContent });
        }
      }
    }
  } catch {}
  await interaction.reply({ content: `Teşekkürler! Güncel oy durumu: +${sum.up} / -${sum.down}`, ephemeral: true });
}

module.exports = { handleInteraction };

async function markLogStatus(guild, data, status, moderatorUser, messageUrl) {
  try {
    const logChannelId = process.env.CONFESSION_LOG_CHANNEL_ID;
    if (!logChannelId || !data?.log_message_id) return;
    let ch = guild.channels.cache.get(logChannelId);
    if (!ch) ch = await guild.channels.fetch(logChannelId).catch(()=>null);
    if (!ch) return;
    const msg = await ch.messages.fetch(data.log_message_id).catch(()=>null);
    if (!msg) return;
    const who = moderatorUser ? `${moderatorUser} (${moderatorUser.tag || moderatorUser.user?.tag || ''})` : 'Bilinmiyor';
    const line = status === 'approved'
      ? `\n✅ Onaylandı • Onaylayan: ${who}${messageUrl ? ` • Bağlantı: ${messageUrl}` : ''}`
      : `\n❌ Reddedildi • İşlemi yapan: ${who}`;
    const content = `${msg.content}${line}`;
    await msg.edit({ content });
  } catch {}
}

async function openCommentModal(interaction) {
  const id = interaction.customId; 
  const confessionId = id.split(':')[1];
  if (!confessionId) {
    return interaction.reply({ ephemeral: true, content: 'Geçersiz yorum isteği.' });
  }

  const modal = new ModalBuilder()
    .setTitle('Yorum Yap')
    .setCustomId(`${IDS.commentModal}:${confessionId}`);

  const input = new TextInputBuilder()
    .setCustomId(IDS.commentText)
    .setLabel('Yorumun')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(500);

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function submitComment(interaction) {
  await interaction.deferReply({ ephemeral: true });

  try {
    const parts = interaction.customId.split(':'); 
    const confessionId = Number(parts[1]);
    const text = interaction.fields.getTextInputValue(IDS.commentText)?.trim();

    if (!confessionId || !text || text.length < 2) {
      return interaction.editReply({ content: 'Yorum çok kısa.' });
    }

    const data = getConfessionById(confessionId);
    if (!data) {
      return interaction.editReply({ content: 'İtiraf bulunamadı.' });
    }

    const messageId = data.published_message_id || data.public_message_id || data.message_id;
    if (!messageId) {
      return interaction.editReply({ content: 'İtiraf henüz yayınlanmamış veya mesajı bulunamadı.' });
    }

    const channelId = process.env.CONFESSION_CHANNEL_ID;
    let channel = interaction.guild.channels.cache.get(channelId);
    if (!channel) channel = await interaction.guild.channels.fetch(channelId).catch(()=>null);
    if (!channel || channel.type !== ChannelType.GuildText) {
      return interaction.editReply({ content: 'İtiraf kanalı bulunamadı.' });
    }

    const msg = await channel.messages.fetch(messageId).catch(() => null);
    if (!msg) {
      return interaction.editReply({ content: 'İtiraf mesajı bulunamadı.' });
    }

    let thread = null;
    if (data.thread_id) {
      thread = interaction.client.channels.cache.get(data.thread_id) || await interaction.client.channels.fetch(data.thread_id).catch(()=>null);
    }
    if (!thread) {
      thread = await msg.startThread({
        name: `İtiraf #${confessionId} • Yorumlar`,
        autoArchiveDuration: 10080 
      });
      try { await setConfessionThread(confessionId, thread.id); } catch {}
    }

    await thread.send({
      content: `💬 ${interaction.user}: ${text}`,
      allowedMentions: { users: [], roles: [], repliedUser: false }
    });

    await interaction.editReply({ content: 'Yorumun paylaşıldı.' });
  } catch (e) {
    console.error('submitComment hata:', e);
    await interaction.editReply({ content: 'Yorum gönderilirken hata oluştu.' });
  }
}

// YENİ: Kanal seçimi butonu -> select menü
async function openChannelSelect(interaction) {
  const modRoleId = process.env.MOD_ROLE_ID;
  if (modRoleId && !interaction.member.roles.cache.has(modRoleId)) {
    return interaction.reply({ ephemeral: true, content: 'Yetkin yok.' });
  }

  const confessionId = interaction.customId.split(':')[1];
  if (!confessionId) return interaction.reply({ ephemeral: true, content: 'Geçersiz ID.' });

  const raw = process.env.CONFESSION_PUBLISH_CHANNELS;
  if (!raw) {
    return interaction.reply({ ephemeral: true, content: 'CONFESSION_PUBLISH_CHANNELS tanımlı değil.' });
  }

  const items = raw.split(',').map(s => s.trim()).filter(Boolean)
    .map(pair => {
      const [label, id] = pair.split(':');
      return { label: (label || id).slice(0, 100), value: id };
    }).filter(o => /^\d+$/.test(o.value));

  if (items.length === 0) {
    return interaction.reply({ ephemeral: true, content: 'Geçerli kanal eşlemesi yok.' });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`${IDS.channelSelect}:${confessionId}`)
    .setPlaceholder('Yayın kanalı seçin')
    .addOptions(items)
    .setMinValues(1)
    .setMaxValues(1);

  const row = new ActionRowBuilder().addComponents(select);

  return interaction.reply({
    ephemeral: true,
    content: `İtiraf #${confessionId} için kanal seçin:`,
    components: [row]
  });
}

async function handleChannelSelect(interaction) {
  await interaction.deferReply({ ephemeral: true });
  try {
    const parts = interaction.customId.split(':');
    const confessionId = Number(parts[1]);
    if (!confessionId) return interaction.editReply({ content: 'ID geçersiz.' });

    const data = getConfessionById(confessionId);
    if (!data) return interaction.editReply({ content: 'Kayıt bulunamadı.' });

    const selectedChannelId = interaction.values?.[0];
    if (!selectedChannelId) return interaction.editReply({ content: 'Kanal seçilmedi.' });

    let target = interaction.guild.channels.cache.get(selectedChannelId);
    if (!target) target = await interaction.guild.channels.fetch(selectedChannelId).catch(()=>null);
    if (!target || target.type !== ChannelType.GuildText) {
      return interaction.editReply({ content: 'Seçilen kanal geçersiz.' });
    }


    if (data.status === 'approved' && (data.published_message_id || data.public_message_id)) {
      return interaction.editReply({ content: 'Bu itiraf zaten yayınlanmış.' });
    }


    let pubFile;
    try {
      const author = data.author_id ? await interaction.guild.members.fetch(data.author_id).catch(()=>null) : null;
      const avatar = data.anonymous
        ? 'https://avatars.githubusercontent.com/u/583231?v=4'
        : (author ? (author.user.displayAvatarURL({ extension: 'png', size: 128 }) || 'https://avatars.githubusercontent.com/u/583231?v=4') : 'https://avatars.githubusercontent.com/u/583231?v=4');

      const buffer = await renderConfessionImage({
        text: data.text,
        authorTag: data.anonymous ? 'Anonim' : (author ? author.user.tag : 'Bilinmiyor'),
        avatarUrl: avatar,
        anonymous: !!data.anonymous,
        category: data.category || null
      });
      pubFile = { attachment: buffer, name: 'itiraf.png' };
    } catch (e) {
      console.warn('Render hata:', e.message);
    }

    const row = buildPublicComponents(confessionId);
    const header = `# İtiraf #${confessionId}${data.category ? ` • 🏷️ ${data.category}` : ''}`;
    const payload = { content: header, components: [row] };
    if (pubFile && Buffer.isBuffer(pubFile.attachment)) payload.files = [pubFile];
    else payload.content += `\n\n${data.text}`;

    const sent = await target.send(payload);
    approveConfession(confessionId, sent.id);

    await markLogStatus(interaction.guild, data, 'approved', interaction.user, sent.url).catch(()=>{});
    await interaction.editReply({ content: `İtiraf seçilen kanala yayınlandı: <#${selectedChannelId}>` });
  } catch (e) {
    console.error('handleChannelSelect hata:', e);
    await interaction.editReply({ content: 'Yayın sırasında hata.' });
  }
}
