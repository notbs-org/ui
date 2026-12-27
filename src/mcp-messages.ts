/** Working with one's own AI program over the Model Context Protocol. */
export const mcpEn = {
  mcpSettingTitle: 'Own AI programs (MCP)',
  mcpSettingLabel: 'People may read with their own AI program',
  mcpSettingHint:
    'On: everyone in the company can connect their own AI program. It reads what the person may read here, prices, invoices, open items and revenue included. Internal calculations stay inside. What it reads goes to the model set up in that program, possibly outside the company; the AI settings here do not apply to it. Off: no program gets any data.',
  mcpSettingOn: 'Own AI programs may only read.',
  mcpProposalsLabel: 'Programs may prepare changes',
  mcpProposalsHint:
    'On: the program can prepare quotations, orders, purchase orders, goods receipts, shipments, mails, service cases, articles, customers and suppliers, with the rights of the person. Nothing is written until the person checks and confirms it here.',
  mcpProposalsOn: 'Own AI programs may read and prepare changes.',
  mcpSettingOff: 'Own AI programs no longer get any data.',
  mcpSettingDenied: 'You may not change this setting.',
  mcpSettingFailed: 'The setting could not be saved. Try again.',
  mcpPrograms: 'Own AI programs',
  mcpProgramsIntro: 'Ask your own AI program. It works with your rights.',
  mcpReads:
    'It reads with your rights: quotations, orders, purchase orders, articles, prices, stock, partners, invoices, open items, revenue and documents. This covers every company you belong to that has switched it on.',
  mcpPrepares:
    'It can also prepare changes, such as a quotation or a new article, and gives you a link. Nothing is written until you check and confirm it here.',
  mcpOff:
    'Your company has not switched this on. An administrator can do so under Administration → API & AI programs.',
  mcpConnect: 'Connect a program',
  mcpAddress: 'Address for {company}',
  mcpCopy: 'Copy',
  mcpCopied: 'Address copied.',
  mcpCopyFailed: 'Copying did not work. Select the address and copy it.',
  mcpStepAdd:
    'In your program, add an MCP server with this address (type: remote or HTTP).',
  mcpStepSignIn: 'The program opens the sign-in in your browser. Sign in.',
  mcpStepAllow: 'Allow access. Then ask your question in the program.',
  mcpLocalOnly:
    'The program must run on your computer. Connect only programs you set up yourself, and never pass on the address your browser shows after signing in.',
  mcpOtherCompany:
    'For another company, switch the company and copy its address.',
  mcpNotice:
    'What the program reads goes to the model set up in that program. The AI settings of Not Another Business System do not apply to it.',
  mcpConnected: 'Connected programs',
  mcpAllowedRead: '{company} lets them read.',
  mcpAllowedPrepare: '{company} lets them read and prepare changes.',
  mcpAllowedNothing:
    '{company} has not switched this on: they get nothing from here.',
  mcpConnectedSince: 'Connected on {date}',
  mcpNone: 'No program is connected yet.',
  mcpDisconnect: 'Disconnect',
  mcpDisconnected: '{name} is disconnected.',
  mcpDisconnectFailed: '{name} could not be disconnected. Try again.',
  mcpSignIn: 'Sign in to see your AI programs.',
  mcpUnavailable: 'Your AI programs could not be read. Try again.',
  mcpRetry: 'Read again',
  mcpPreparedBy:
    'Prepared by your AI program “{name}”. Check it before you confirm.',
  mcpOtherAccount:
    'This link belongs to a company you cannot open with this account.',
};

export const mcpDe = {
  mcpSettingTitle: 'Eigene KI-Programme (MCP)',
  mcpSettingLabel: 'Mit dem eigenen KI-Programm lesen erlauben',
  mcpSettingHint:
    'Ein: Alle in der Firma können ihr eigenes KI-Programm verbinden. Es liest, was die Person auch hier lesen darf, auch Preise, Rechnungen, offene Posten und Umsätze. Interne Kalkulationen bleiben im Haus. Was es liest, geht an das Modell, das in diesem Programm eingestellt ist, auch außerhalb der Firma; die KI-Einstellungen hier gelten dafür nicht. Aus: Kein Programm bekommt Daten.',
  mcpSettingOn: 'Eigene KI-Programme dürfen nur lesen.',
  mcpProposalsLabel: 'Programme dürfen Änderungen vorbereiten',
  mcpProposalsHint:
    'Ein: Das Programm kann Angebote, Aufträge, Bestellungen, Wareneingänge, Lieferungen, E-Mails, Servicefälle, Artikel, Kunden und Lieferanten vorbereiten, mit den Rechten der Person. Geschrieben wird erst, wenn die Person es hier prüft und bestätigt.',
  mcpProposalsOn:
    'Eigene KI-Programme dürfen lesen und Änderungen vorbereiten.',
  mcpSettingOff: 'Eigene KI-Programme bekommen keine Daten mehr.',
  mcpSettingDenied: 'Du darfst diese Einstellung nicht ändern.',
  mcpSettingFailed:
    'Die Einstellung konnte nicht gespeichert werden. Versuche es noch einmal.',
  mcpPrograms: 'Eigene KI-Programme',
  mcpProgramsIntro:
    'Frag dein eigenes KI-Programm. Es arbeitet mit deinen Rechten.',
  mcpReads:
    'Es liest mit deinen Rechten: Angebote, Aufträge, Bestellungen, Artikel, Preise, Bestände, Partner, Rechnungen, offene Posten, Umsätze und Dokumente. Das gilt für jede Firma, zu der du gehörst und die es eingeschaltet hat.',
  mcpPrepares:
    'Es kann auch Änderungen vorbereiten, zum Beispiel ein Angebot oder einen neuen Artikel, und gibt dir einen Link. Geschrieben wird erst, wenn du es hier prüfst und bestätigst.',
  mcpOff:
    'Deine Firma hat das nicht eingeschaltet. Wer sie verwaltet, kann es unter Administration → API & KI-Programme einschalten.',
  mcpConnect: 'Programm verbinden',
  mcpAddress: 'Adresse für {company}',
  mcpCopy: 'Kopieren',
  mcpCopied: 'Adresse kopiert.',
  mcpCopyFailed:
    'Kopieren hat nicht geklappt. Markiere die Adresse und kopiere sie.',
  mcpStepAdd:
    'Lege in deinem Programm einen MCP-Server mit dieser Adresse an (Typ: remote oder HTTP).',
  mcpStepSignIn:
    'Das Programm öffnet die Anmeldung in deinem Browser. Melde dich an.',
  mcpStepAllow: 'Erlaube den Zugriff. Dann stell deine Frage im Programm.',
  mcpLocalOnly:
    'Das Programm muss auf deinem Computer laufen. Verbinde nur Programme, die du selbst einrichtest, und gib die Adresse, die dein Browser nach der Anmeldung zeigt, nie weiter.',
  mcpOtherCompany:
    'Für eine andere Firma wechselst du die Firma und kopierst dort die Adresse.',
  mcpNotice:
    'Was das Programm liest, geht an das Modell, das dort eingestellt ist. Die KI-Einstellungen von Not Another Business System gelten dafür nicht.',
  mcpConnected: 'Verbundene Programme',
  mcpAllowedRead: 'In {company} dürfen sie lesen.',
  mcpAllowedPrepare:
    'In {company} dürfen sie lesen und Änderungen vorbereiten.',
  mcpAllowedNothing:
    '{company} hat das nicht eingeschaltet: Von hier bekommen sie nichts.',
  mcpConnectedSince: 'Verbunden am {date}',
  mcpNone: 'Noch ist kein Programm verbunden.',
  mcpDisconnect: 'Trennen',
  mcpDisconnected: '{name} ist getrennt.',
  mcpDisconnectFailed:
    '{name} konnte nicht getrennt werden. Versuche es noch einmal.',
  mcpSignIn: 'Melde dich an, um deine KI-Programme zu sehen.',
  mcpUnavailable:
    'Deine KI-Programme konnten nicht gelesen werden. Versuche es noch einmal.',
  mcpRetry: 'Noch einmal lesen',
  mcpPreparedBy:
    'Vorbereitet von deinem KI-Programm „{name}“. Prüfe es, bevor du bestätigst.',
  mcpOtherAccount:
    'Dieser Link gehört zu einer Firma, die du mit diesem Konto nicht öffnen kannst.',
} satisfies Record<keyof typeof mcpEn, string>;
