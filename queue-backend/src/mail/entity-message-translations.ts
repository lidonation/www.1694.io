import type {
  MessageKey,
  MessageLocale,
} from '../governance-core/entity-messages/entity-message.contract';
type Translation = Exclude<MessageLocale, 'en'>;

// Draft copy. Every locale and template requires its own wording approval.
export const translatedSubjects = {
  de: 'Neuigkeiten zu einem Profil auf 1694.io',
  ja: '1694.ioのプロフィールに関するお知らせ',
  sw: 'Taarifa kuhusu wasifu kwenye 1694.io',
  vi: 'Thông tin cập nhật về hồ sơ trên 1694.io',
  zh: '1694.io 上的资料页有新动态',
};
export const translatedFields = {
  de: { name: 'Name', logo: 'Logo', website: 'Website' },
  ja: { name: '名前', logo: 'ロゴ', website: 'ウェブサイト' },
  sw: { name: 'Jina', logo: 'Nembo', website: 'Tovuti' },
  vi: { name: 'Tên', logo: 'Biểu trưng', website: 'Trang web' },
  zh: { name: '名称', logo: '标志', website: '网站' },
};
export const translatedCopy: Record<Translation, Record<MessageKey, string>> = {
  de: {
    claim_review_started:
      'Dein Antrag wird geprüft. Die Prüfung begann am {date}. Jemand von Lido Nation kann dir an {email} schreiben.',
    claim_approved:
      'Dein Antrag wurde am {date} genehmigt. Du verwaltest jetzt dieses Profil: Ergänze deine Angaben und verknüpfe auf Wunsch eine Wallet.',
    second_manager_approved:
      'Am {date} wurde eine zweite Person für die Verwaltung von {entity} zugelassen: {name}, {role}.',
    claim_declined:
      'Dein Antrag wurde am {date} abgelehnt. Die Begründung der prüfenden Person: „{reason}“.\n\nNeuen Antrag stellen: {profileUrl}\nUm erneute Prüfung bitten: {disputeUrl}',
    someone_asked:
      'Jemand hat ebenfalls beantragt, dieses Profil zu verwalten. Am {date} hat ein anderes Konto einen Antrag gestellt. Du erfährst erst, wer es ist, wenn der Antrag genehmigt wird. Wenn du das für falsch hältst, melde einen Einwand.',
    dispute_closed_changed:
      'Dein Einwand zu {entity} wurde am {date} abgeschlossen. Was geändert wurde: „{words}“.',
    dispute_closed_unchanged:
      'Dein Einwand zu {entity} wurde am {date} ohne Änderung abgeschlossen: „{words}“.',
    detail_approved: '{field}: genehmigt und jetzt sichtbar.',
    detail_refused:
      '{field}: abgelehnt. Die Begründung der prüfenden Person: „{reason}“.',
    link_published: 'Deine Verknüpfung wurde am {date} veröffentlicht.',
    link_refused:
      'Der Nachweis ist fehlgeschlagen. Die Begründung der prüfenden Person: „{reason}“.',
    link_revoked: 'Von Lido Nation am {date} widerrufen. Grund: „{reason}“.',
    action_tied: 'Die Aktion „{title}“ wird jetzt in deinem Profil angezeigt.',
    tie_refused:
      'Wir haben „{title}“ nicht mit deinem Profil verknüpft. Die Begründung der prüfenden Person: „{reason}“.',
    action_untied:
      'Die Aktion „{title}“ wird nicht mehr in deinem Profil angezeigt: Lido Nation hat die Zuordnung am {date} aufgehoben. Grund: „{reason}“. Wenn das falsch ist, melde einen Einwand.',
    manager_removed:
      'Du verwaltest {entity} nicht mehr: Lido Nation hat dich am {date} entfernt. Grund: „{reason}“.',
    manager_removed_other:
      'Lido Nation hat am {date} eine Person aus der Verwaltung von {entity} entfernt.',
    manager_stopped_other:
      'Eine Person hat am {date} die Verwaltung von {entity} aufgegeben.',
    last_manager_stopped:
      'Du hast die Verwaltung von {entity} am {date} aufgegeben. Das Profil wird nicht mehr verwaltet; du kannst es erneut beanspruchen.',
    work_listed:
      'Dein Vorschlag „{work}“ wurde genehmigt. Er steht jetzt unter „Geleistete Arbeit“.',
    work_unlinked:
      'Du hast eine falsche Verknüpfung gemeldet. „{work}“ ist unter „Geleistete Arbeit“ nicht mehr mit „{award}“ verknüpft.',
    work_refused:
      'Wir haben deine Anfrage zu „{work}“ geprüft und unter „Geleistete Arbeit“ nichts geändert. Die Begründung der prüfenden Person: „{reason}“.',
    merged: '{source} wurde am {date} mit {target} zusammengeführt.',
  },
  ja: {
    claim_review_started:
      'あなたの申請を確認しています。確認開始日：{date}。Lido Nationの担当者から{email}に連絡することがあります。',
    claim_approved:
      'あなたの申請は{date}に承認されました。このプロフィールを管理できるようになりました。詳細を追加し、必要に応じてウォレットをリンクしてください。',
    second_manager_approved:
      '{date}に{entity}の2人目の管理者が承認されました：{name}（{role}）。',
    claim_declined:
      'あなたの申請は{date}に却下されました。審査担当者が記した理由：「{reason}」。\n\n新しく申請する：{profileUrl}\n再審査を依頼する：{disputeUrl}',
    someone_asked:
      'このプロフィールの管理を希望する人がほかにもいます。{date}に別のアカウントから申請がありました。承認された場合に限り、申請者が誰かをお知らせします。誤りだと思う場合は異議を申し立ててください。',
    dispute_closed_changed:
      '{entity}に関するあなたの異議申し立ては{date}に終了しました。変更内容：「{words}」。',
    dispute_closed_unchanged:
      '{entity}に関するあなたの異議申し立ては{date}に変更なしで終了しました：「{words}」。',
    detail_approved: '{field}：承認され、表示されています。',
    detail_refused:
      '{field}：却下されました。審査担当者が記した理由：「{reason}」。',
    link_published: 'あなたのリンクは{date}に公開されました。',
    link_refused:
      '証明が認められませんでした。審査担当者が記した理由：「{reason}」。',
    link_revoked:
      'Lido Nationにより{date}に取り消されました。理由：「{reason}」。',
    action_tied:
      'アクション「{title}」があなたのプロフィールに表示されるようになりました。',
    tie_refused:
      '「{title}」はプロフィールに関連付けられませんでした。審査担当者が記した理由：「{reason}」。',
    action_untied:
      'アクション「{title}」はプロフィールに表示されなくなりました。Lido Nationが{date}に関連付けを解除しました。理由：「{reason}」。誤りの場合は異議を申し立ててください。',
    manager_removed:
      '{date}にLido Nationにより削除されたため、あなたは{entity}を管理できなくなりました。理由：「{reason}」。',
    manager_removed_other:
      '{date}にLido Nationが{entity}の管理者1人を削除しました。',
    manager_stopped_other: '{date}に{entity}の管理者1人が管理をやめました。',
    last_manager_stopped:
      'あなたは{date}に{entity}の管理をやめました。プロフィールに管理者はいません。再度申請できます。',
    work_listed: 'ご提案の「{work}」が承認され、「活動実績」に記録されました。',
    work_unlinked:
      '誤ったリンクのご報告を受け、「活動実績」で「{work}」と「{award}」のリンクを解除しました。',
    work_refused:
      '「{work}」に関するご依頼を確認しましたが、「活動実績」は変更していません。審査担当者が記した理由：「{reason}」。',
    merged: '{source}は{date}に{target}へ統合されました。',
  },
  sw: {
    claim_review_started:
      'Ombi lako linakaguliwa. Ukaguzi ulianza tarehe {date}. Mtu kutoka Lido Nation anaweza kukuandikia kwa {email}.',
    claim_approved:
      'Ombi lako liliidhinishwa tarehe {date}. Sasa unasimamia wasifu huu: ongeza maelezo yako, kisha unganisha pochi ukitaka.',
    second_manager_approved:
      'Msimamizi wa pili wa {entity} aliidhinishwa tarehe {date}: {name}, {role}.',
    claim_declined:
      'Ombi lako lilikataliwa tarehe {date}. Sababu, kwa maneno ya mkaguzi: “{reason}”.\n\nAnzisha ombi jipya: {profileUrl}\nOmba ukaguzi mwingine: {disputeUrl}',
    someone_asked:
      'Mtu mwingine ameomba kusimamia wasifu huu pia. Tarehe {date} akaunti nyingine ilituma ombi. Utaambiwa ni nani iwapo tu ombi litaidhinishwa. Ukiona kuna kosa, wasilisha pingamizi.',
    dispute_closed_changed:
      'Pingamizi lako kuhusu {entity} lilifungwa tarehe {date}. Kilichobadilika: “{words}”.',
    dispute_closed_unchanged:
      'Pingamizi lako kuhusu {entity} lilifungwa tarehe {date} bila mabadiliko: “{words}”.',
    detail_approved: '{field}: imeidhinishwa, sasa inaonekana.',
    detail_refused:
      '{field}: imekataliwa. Sababu, kwa maneno ya mkaguzi: “{reason}”.',
    link_published: 'Kiungo chako kilichapishwa tarehe {date}.',
    link_refused:
      'Uthibitisho haukukubaliwa. Sababu, kwa maneno ya mkaguzi: “{reason}”.',
    link_revoked:
      'Lido Nation ilifuta kiungo tarehe {date}. Sababu: “{reason}”.',
    action_tied: 'Hatua “{title}” sasa imeorodheshwa kwenye wasifu wako.',
    tie_refused:
      'Hatukuhusisha “{title}” na wasifu wako. Sababu, kwa maneno ya mkaguzi: “{reason}”.',
    action_untied:
      'Hatua “{title}” haijaorodheshwa tena kwenye wasifu wako. Lido Nation iliondoa uhusiano huo tarehe {date}. Sababu: “{reason}”. Ukiona kuna kosa, wasilisha pingamizi.',
    manager_removed:
      'Husimamii tena {entity}: Lido Nation ilikuondoa tarehe {date}. Sababu: “{reason}”.',
    manager_removed_other:
      'Lido Nation ilimwondoa msimamizi mmoja wa {entity} tarehe {date}.',
    manager_stopped_other:
      'Msimamizi mmoja wa {entity} aliacha kuisimamia tarehe {date}.',
    last_manager_stopped:
      'Uliacha kusimamia {entity} tarehe {date}. Wasifu hauna msimamizi sasa; unaweza kuomba kuusimamia tena.',
    work_listed:
      'Pendekezo lako “{work}” limeidhinishwa. Sasa limerekodiwa kwenye “Kazi zilizofanywa”.',
    work_unlinked:
      'Uliripoti kiungo kisicho sahihi. “{work}” haijaunganishwa tena na “{award}” kwenye “Kazi zilizofanywa”.',
    work_refused:
      'Tulikagua ombi lako kuhusu “{work}” na hatukubadilisha chochote kwenye “Kazi zilizofanywa”. Sababu, kwa maneno ya mkaguzi: “{reason}”.',
    merged: '{source} iliunganishwa na {target} tarehe {date}.',
  },
  vi: {
    claim_review_started:
      'Yêu cầu của bạn đang được kiểm tra. Việc kiểm tra bắt đầu ngày {date}. Một người tại Lido Nation có thể liên hệ với bạn qua {email}.',
    claim_approved:
      'Yêu cầu của bạn được chấp thuận ngày {date}. Bạn hiện quản lý hồ sơ này: hãy thêm thông tin rồi liên kết ví nếu muốn.',
    second_manager_approved:
      'Người quản lý thứ hai của {entity} được chấp thuận ngày {date}: {name}, {role}.',
    claim_declined:
      'Yêu cầu của bạn bị từ chối ngày {date}. Lý do theo lời người xét duyệt: “{reason}”.\n\nGửi yêu cầu mới: {profileUrl}\nĐề nghị xem xét lại: {disputeUrl}',
    someone_asked:
      'Có người khác cũng đề nghị quản lý hồ sơ này. Một tài khoản khác đã gửi yêu cầu ngày {date}. Bạn chỉ được biết đó là ai nếu yêu cầu được chấp thuận. Nếu cho rằng có sai sót, hãy gửi khiếu nại.',
    dispute_closed_changed:
      'Khiếu nại của bạn về {entity} đã được đóng ngày {date}. Nội dung thay đổi: “{words}”.',
    dispute_closed_unchanged:
      'Khiếu nại của bạn về {entity} đã được đóng ngày {date} mà không có thay đổi: “{words}”.',
    detail_approved: '{field}: đã được chấp thuận và đang hiển thị.',
    detail_refused:
      '{field}: bị từ chối. Lý do theo lời người xét duyệt: “{reason}”.',
    link_published: 'Liên kết của bạn được công bố ngày {date}.',
    link_refused:
      'Bằng chứng không được chấp nhận. Lý do theo lời người xét duyệt: “{reason}”.',
    link_revoked: 'Lido Nation đã thu hồi ngày {date}. Lý do: “{reason}”.',
    action_tied: 'Hành động “{title}” hiện được liệt kê trên hồ sơ của bạn.',
    tie_refused:
      'Chúng tôi không gắn “{title}” với hồ sơ của bạn. Lý do theo lời người xét duyệt: “{reason}”.',
    action_untied:
      'Hành động “{title}” không còn được liệt kê trên hồ sơ của bạn: Lido Nation đã gỡ liên kết ngày {date}. Lý do: “{reason}”. Nếu có sai sót, hãy gửi khiếu nại.',
    manager_removed:
      'Bạn không còn quản lý {entity}: Lido Nation đã xóa quyền của bạn ngày {date}. Lý do: “{reason}”.',
    manager_removed_other:
      'Lido Nation đã xóa quyền của một người quản lý {entity} ngày {date}.',
    manager_stopped_other:
      'Một người quản lý {entity} đã ngừng quản lý ngày {date}.',
    last_manager_stopped:
      'Bạn đã ngừng quản lý {entity} ngày {date}. Hồ sơ hiện không có người quản lý; bạn có thể gửi yêu cầu quản lý lại.',
    work_listed:
      'Đề xuất “{work}” của bạn đã được chấp thuận và hiện có trong mục “Công việc đã làm”.',
    work_unlinked:
      'Bạn đã báo một liên kết sai. “{work}” không còn được liên kết với “{award}” trong mục “Công việc đã làm”.',
    work_refused:
      'Chúng tôi đã kiểm tra yêu cầu của bạn về “{work}” và không thay đổi gì trong mục “Công việc đã làm”. Lý do theo lời người xét duyệt: “{reason}”.',
    merged: '{source} đã được hợp nhất vào {target} ngày {date}.',
  },
  zh: {
    claim_review_started:
      '你的认领申请正在审核中。审核于 {date} 开始。Lido Nation 的工作人员可能会通过 {email} 联系你。',
    claim_approved:
      '你的认领申请已于 {date} 获批。你现在可以管理此资料页：请添加资料，并可按需关联钱包。',
    second_manager_approved:
      '{entity} 的第二位管理员已于 {date} 获批：{name}，{role}。',
    claim_declined:
      '你的认领申请已于 {date} 被拒绝。审核人员给出的理由：“{reason}”。\n\n发起新的认领申请：{profileUrl}\n申请复核：{disputeUrl}',
    someone_asked:
      '另有一人也申请管理此资料页。另一个账户于 {date} 提交了认领申请。只有在申请获批后，你才会得知对方是谁。如果你认为有误，请提出异议。',
    dispute_closed_changed:
      '你对 {entity} 提出的异议已于 {date} 结案。变更内容：“{words}”。',
    dispute_closed_unchanged:
      '你对 {entity} 提出的异议已于 {date} 结案，未作更改：“{words}”。',
    detail_approved: '{field}：已批准，现已显示。',
    detail_refused: '{field}：已拒绝。审核人员给出的理由：“{reason}”。',
    link_published: '你的链接已于 {date} 发布。',
    link_refused: '证明未通过。审核人员给出的理由：“{reason}”。',
    link_revoked: 'Lido Nation 于 {date} 撤销了链接。理由：“{reason}”。',
    action_tied: '行动“{title}”现已列在你的资料页上。',
    tie_refused:
      '我们没有将“{title}”关联至你的资料页。审核人员给出的理由：“{reason}”。',
    action_untied:
      '行动“{title}”不再列在你的资料页上：Lido Nation 已于 {date} 解除关联。理由：“{reason}”。如果有误，请提出异议。',
    manager_removed:
      '你不再管理 {entity}：Lido Nation 已于 {date} 移除你的权限。理由：“{reason}”。',
    manager_removed_other:
      'Lido Nation 已于 {date} 移除 {entity} 的一位管理员。',
    manager_stopped_other: '{entity} 的一位管理员已于 {date} 停止管理。',
    last_manager_stopped:
      '你已于 {date} 停止管理 {entity}。该资料页目前无人管理，你可以重新申请认领。',
    work_listed: '你建议的“{work}”已获批准，现已记录在“工作成果”中。',
    work_unlinked:
      '你报告了一个错误的关联。在“工作成果”中，“{work}”不再与“{award}”关联。',
    work_refused:
      '我们核查了你关于“{work}”的请求，未更改“工作成果”中的内容。审核人员给出的理由：“{reason}”。',
    merged: '{source} 已于 {date} 合并到 {target}。',
  },
};
