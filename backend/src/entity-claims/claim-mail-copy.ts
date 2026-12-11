import type { MessageLocale } from '../entity-messages/entity-message.contract';

// Each locale's v1 approval covers both subject and body. Bump that locale's
// version before changing approved wording.
export const claimConfirmationCopy = {
  en: {
    version: 'v1',
    subject: 'Confirm your email for an entity claim on 1694.io',
    body: 'Confirm your email address for your claim to manage {entity} on 1694.io.\n\nOpen this single-use link to confirm your email address:\n{link}\n\nThe link expires in 24 hours. Confirming your email does not approve your claim. A person at Lido Nation must check it.\n\nIf you did not ask to manage this profile, ignore this email. No claim will enter review without confirmation.\n',
  },
  de: {
    version: 'v1',
    subject: 'Bestätige deine E-Mail-Adresse für deinen Antrag auf 1694.io',
    body: 'Bestätige deine E-Mail-Adresse für deinen Antrag, das Profil von {entity} auf 1694.io zu verwalten.\n\nÖffne diesen einmalig nutzbaren Link, um deine E-Mail-Adresse zu bestätigen:\n{link}\n\nDer Link läuft nach 24 Stunden ab. Die Bestätigung deiner E-Mail-Adresse bedeutet nicht, dass dein Antrag genehmigt ist. Eine Person bei Lido Nation muss ihn prüfen.\n\nWenn du nicht beantragt hast, dieses Profil zu verwalten, ignoriere diese E-Mail. Ohne Bestätigung wird der Antrag nicht geprüft.\n',
  },
  ja: {
    version: 'v1',
    subject: '1694.ioの管理申請：メールアドレスを確認してください',
    body: '1694.ioで{entity}のプロフィールを管理する申請に使用したメールアドレスを確認してください。\n\nメールアドレスを確認するには、1回だけ使える次のリンクを開いてください：\n{link}\n\nリンクの有効期限は24時間です。メールアドレスの確認は申請の承認ではありません。Lido Nationの担当者が申請を審査します。\n\nこのプロフィールの管理を申請していない場合は、このメールを無視してください。メールアドレスが確認されない限り、審査は開始されません。\n',
  },
  sw: {
    version: 'v1',
    subject: 'Thibitisha barua pepe yako kwa ombi la usimamizi kwenye 1694.io',
    body: 'Thibitisha anwani yako ya barua pepe kwa ombi lako la kusimamia wasifu wa {entity} kwenye 1694.io.\n\nFungua kiungo hiki cha matumizi ya mara moja ili kuthibitisha anwani yako ya barua pepe:\n{link}\n\nKiungo kitaisha muda baada ya saa 24. Kuthibitisha anwani yako ya barua pepe hakumaanishi kuwa ombi lako limeidhinishwa. Mtu wa Lido Nation lazima alikague.\n\nIkiwa hukuomba kusimamia wasifu huu, puuza ujumbe huu. Ombi halitakaguliwa bila uthibitisho.\n',
  },
  vi: {
    version: 'v1',
    subject: 'Xác nhận email cho yêu cầu quản lý hồ sơ trên 1694.io',
    body: 'Hãy xác nhận địa chỉ email dùng để yêu cầu quản lý hồ sơ của {entity} trên 1694.io.\n\nMở liên kết dùng một lần sau đây để xác nhận địa chỉ email của bạn:\n{link}\n\nLiên kết hết hạn sau 24 giờ. Xác nhận email không có nghĩa là yêu cầu được chấp thuận. Một người tại Lido Nation phải xem xét yêu cầu.\n\nNếu bạn không yêu cầu quản lý hồ sơ này, hãy bỏ qua email. Yêu cầu sẽ không được xem xét nếu chưa xác nhận email.\n',
  },
  zh: {
    version: 'v1',
    subject: '确认您在 1694.io 上申请管理资料时使用的邮箱',
    body: '请确认您在 1694.io 上申请管理 {entity} 的资料页时使用的邮箱地址。\n\n请打开以下一次性链接以确认邮箱地址：\n{link}\n\n链接将在 24 小时后失效。确认邮箱并不代表您的申请已获批准。申请须由 Lido Nation 的工作人员审核。\n\n如果您没有申请管理此资料页，请忽略这封邮件。未经邮箱确认，申请不会进入审核流程。\n',
  },
} satisfies Record<
  MessageLocale,
  { version: string; subject: string; body: string }
>;

export const claimConfirmationText = (
  entity: string,
  link: string,
  locale: MessageLocale = 'en',
) =>
  claimConfirmationCopy[locale].body.replace(/\{entity\}|\{link\}/g, (field) =>
    field === '{entity}' ? entity : link,
  );
