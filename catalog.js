// Catalogo di servizi web noti (URL pubblici di ciascun servizio). Ordine alfabetico non richiesto: il dialogo lo ordina.
// App native senza versione web: in Wolink diventano scorciatoie che aprono l'app installata (nessun badge).
const APPS = ['iMessage']
// Servizi con client integrato in Wolink (non sono pagine web)
const NATIVE = { Signal: 'signal' }
const PRESETS = {
  // messaggistica
  WhatsApp: 'https://web.whatsapp.com', 'WhatsApp Business': 'https://web.whatsapp.com', Telegram: 'https://web.telegram.org/a/',
  Messenger: 'https://www.messenger.com', Instagram: 'https://www.instagram.com/direct/inbox/',
  Discord: 'https://discord.com/app', Slack: 'https://app.slack.com/client', 'Microsoft Teams': 'https://teams.microsoft.com',
  Skype: 'https://web.skype.com', 'Google Chat': 'https://chat.google.com', 'Google Messages': 'https://messages.google.com/web',
  'Google Voice': 'https://voice.google.com', Threema: 'https://web.threema.ch', Element: 'https://app.element.io', 'Rocket.Chat': 'https://open.rocket.chat', Zulip: 'https://zulip.com', Gitter: 'https://app.gitter.im', Twist: 'https://twist.com',
  Wire: 'https://app.wire.com', Zalo: 'https://chat.zalo.me', Tinder: 'https://tinder.com', Bumble: 'https://bumble.com',
  // email
  Gmail: 'https://mail.google.com', Outlook: 'https://outlook.live.com/mail', 'Outlook 365': 'https://outlook.office.com/mail',
  'Yahoo Mail': 'https://mail.yahoo.com', 'iCloud Mail': 'https://www.icloud.com/mail', ProtonMail: 'https://mail.proton.me',
  Tutanota: 'https://app.tuta.com', Fastmail: 'https://app.fastmail.com', Zoho: 'https://mail.zoho.com', Hey: 'https://app.hey.com',
  Superhuman: 'https://mail.superhuman.com', 'Libero Mail': 'https://login.libero.it', GMX: 'https://www.gmx.com', 'Mail.ru': 'https://e.mail.ru',
  Yandex: 'https://mail.yandex.com', Mailbox: 'https://app.mailbox.org',
  // social
  Facebook: 'https://www.facebook.com', X: 'https://x.com/messages', LinkedIn: 'https://www.linkedin.com/messaging/',
  Threads: 'https://www.threads.net', Bluesky: 'https://bsky.app', Mastodon: 'https://mastodon.social', Reddit: 'https://www.reddit.com',
  Pinterest: 'https://www.pinterest.com', TikTok: 'https://www.tiktok.com', Snapchat: 'https://web.snapchat.com', Tumblr: 'https://www.tumblr.com',
  YouTube: 'https://www.youtube.com', Twitch: 'https://www.twitch.tv', Vimeo: 'https://vimeo.com', Medium: 'https://medium.com',
  Quora: 'https://www.quora.com', VK: 'https://vk.com', Weibo: 'https://weibo.com', // lavoro, produttività
  Notion: 'https://www.notion.so', Trello: 'https://trello.com', Asana: 'https://app.asana.com', 'Monday.com': 'https://auth.monday.com',
  ClickUp: 'https://app.clickup.com', Linear: 'https://linear.app', Jira: 'https://id.atlassian.com', Confluence: 'https://id.atlassian.com',
  Basecamp: 'https://launchpad.37signals.com', Todoist: 'https://app.todoist.com', TickTick: 'https://ticktick.com/webapp', Evernote: 'https://www.evernote.com/client/web',
  Airtable: 'https://airtable.com', Miro: 'https://miro.com/app', Figma: 'https://www.figma.com', Canva: 'https://www.canva.com',
  Coda: 'https://coda.io', Slite: 'https://slite.com', Workflowy: 'https://workflowy.com', Habitica: 'https://habitica.com', Toggl: 'https://track.toggl.com', Harvest: 'https://id.getharvest.com',
  Calendly: 'https://calendly.com/app', 'Google Calendar': 'https://calendar.google.com', 'Google Drive': 'https://drive.google.com',
  'Google Docs': 'https://docs.google.com', 'Google Sheets': 'https://docs.google.com/spreadsheets', 'Google Meet': 'https://meet.google.com',
  'Google Keep': 'https://keep.google.com', 'Google Tasks': 'https://tasks.google.com', 'Google Analytics': 'https://analytics.google.com',
  'Google Photos': 'https://photos.google.com', 'Google Maps': 'https://maps.google.com', 'Google Translate': 'https://translate.google.com',
  Dropbox: 'https://www.dropbox.com', OneDrive: 'https://onedrive.live.com', 'iCloud Drive': 'https://www.icloud.com', Box: 'https://app.box.com',
  'Microsoft 365': 'https://www.office.com', Word: 'https://word.cloud.microsoft', Excel: 'https://excel.cloud.microsoft', PowerPoint: 'https://powerpoint.cloud.microsoft',
  'OneNote': 'https://www.onenote.com/notebooks', 'To Do': 'https://to-do.live.com', Planner: 'https://tasks.office.com',
  // videochiamate
  Zoom: 'https://app.zoom.us/wc', 'Whereby': 'https://whereby.com', Jitsi: 'https://meet.jit.si', Webex: 'https://web.webex.com',
  GoToMeeting: 'https://app.goto.com', Loom: 'https://www.loom.com/home', Riverside: 'https://riverside.fm',
  // supporto, CRM, vendite
  Intercom: 'https://app.intercom.com', Zendesk: 'https://www.zendesk.com/login/', Freshdesk: 'https://freshdesk.com/login', 'Help Scout': 'https://secure.helpscout.net',
  Crisp: 'https://app.crisp.chat', Drift: 'https://app.drift.com', Tidio: 'https://www.tidio.com/panel', Front: 'https://app.frontapp.com',
  HubSpot: 'https://app.hubspot.com', Salesforce: 'https://login.salesforce.com', Pipedrive: 'https://app.pipedrive.com', Mailchimp: 'https://login.mailchimp.com', ActiveCampaign: 'https://www.activecampaign.com/login', Brevo: 'https://app.brevo.com', Klaviyo: 'https://www.klaviyo.com/login',
  'Buffer': 'https://publish.buffer.com', Hootsuite: 'https://hootsuite.com/dashboard', 'Later': 'https://app.later.com', Sprout: 'https://app.sproutsocial.com',
  Shopify: 'https://admin.shopify.com', WooCommerce: 'https://woocommerce.com/my-account/', Stripe: 'https://dashboard.stripe.com', PayPal: 'https://www.paypal.com/myaccount/',
  Wise: 'https://wise.com', Revolut: 'https://app.revolut.com', QuickBooks: 'https://app.qbo.intuit.com', Xero: 'https://login.xero.com', 'Fatture in Cloud': 'https://secure.fattureincloud.it',
  // sviluppo
  GitHub: 'https://github.com', GitLab: 'https://gitlab.com', Bitbucket: 'https://bitbucket.org', 'Stack Overflow': 'https://stackoverflow.com',
  Vercel: 'https://vercel.com/dashboard', Netlify: 'https://app.netlify.com', Sentry: 'https://sentry.io', Cloudflare: 'https://dash.cloudflare.com',
  'AWS Console': 'https://console.aws.amazon.com', 'Google Cloud': 'https://console.cloud.google.com', Azure: 'https://portal.azure.com',
  Postman: 'https://web.postman.co', Replit: 'https://replit.com', CodePen: 'https://codepen.io', 'Hacker News': 'https://news.ycombinator.com',
  // AI
  ChatGPT: 'https://chatgpt.com', Claude: 'https://claude.ai', Gemini: 'https://gemini.google.com', Copilot: 'https://copilot.microsoft.com',
  Perplexity: 'https://www.perplexity.ai', Grok: 'https://grok.com', DeepSeek: 'https://chat.deepseek.com', 'Mistral Le Chat': 'https://chat.mistral.ai',
  Poe: 'https://poe.com', 'NotebookLM': 'https://notebooklm.google.com', Midjourney: 'https://www.midjourney.com', HuggingChat: 'https://huggingface.co/chat',
  // musica, media, altro
  Spotify: 'https://open.spotify.com', 'Apple Music': 'https://music.apple.com', 'YouTube Music': 'https://music.youtube.com', SoundCloud: 'https://soundcloud.com',
  Deezer: 'https://www.deezer.com', Tidal: 'https://listen.tidal.com', Netflix: 'https://www.netflix.com', 'Prime Video': 'https://www.primevideo.com',
  'Disney+': 'https://www.disneyplus.com', Pocket: 'https://getpocket.com', Feedly: 'https://feedly.com',
  Wikipedia: 'https://www.wikipedia.org', DeepL: 'https://www.deepl.com/translator', Duolingo: 'https://www.duolingo.com', Bitwarden: 'https://vault.bitwarden.com',
  '1Password': 'https://my.1password.com', Airbnb: 'https://www.airbnb.com', Booking: 'https://www.booking.com', Uber: 'https://m.uber.com'
}
