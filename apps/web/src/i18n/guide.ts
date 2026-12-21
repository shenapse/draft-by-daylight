// Strings for the invited-player quick guide (/guide).
// Step titles do not break inside a word: in Japanese, \u200b marks where a title may wrap.
// The page is meant to be understood at a glance: titles of a few words, at most one short sentence each.
export const guideEn = {
  'guide.nav': 'Guide',
  'guide.pageTitle': 'Player guide',
  'guide.title': 'Player guide',
  'guide.summary': 'Ban and pick killers live with your opponent. No sign-up, just a link.',
  'guide.tryCta': 'Try a 1-minute practice draft',
  'guide.try.heading': 'The fastest way to learn: try it',
  'guide.try.time': '1 minute',
  'guide.try.bot': 'Against a bot',
  'guide.try.noRoom': 'No room needed',

  // Section: 4-step flow
  'guide.flow.title': 'A draft in 4 steps',
  'guide.flow.1.title': 'Open your link',
  'guide.flow.1.body': 'Enter a name and you are in.',
  'guide.flow.2.title': 'Claim captain, then ready',
  'guide.flow.2.body': 'One captain per team. In 1v1, just ready up.',
  'guide.flow.3.title': 'Tap a killer, then confirm',
  'guide.flow.3.body': 'Nothing locks in until you confirm.',
  'guide.flow.4.title': 'Share the result',
  'guide.flow.4.body': 'Confirm the result, then share an image or a link.',
  'guide.mock.killer': 'The Trapper',
  'guide.mock.name': 'Name',

  // Section: roles & room modes
  'guide.roles.title': 'What you can do',
  'guide.roles.captain.tab': 'Team captain',
  'guide.roles.captain.1': 'Bans and picks for the team',
  'guide.roles.captain.2': 'Teammates see your selection live',
  'guide.roles.captain.3': 'Can hand over captaincy anytime',
  'guide.roles.member.tab': 'Team member',
  'guide.roles.member.1': 'Watches the draft live',
  'guide.roles.member.2': 'Cannot ban or pick',
  'guide.roles.member.3': 'Takes over if the captain drops out',
  'guide.roles.duel.tab': '1v1 player',
  'guide.roles.duel.1': 'Plays right away, no captain step',
  'guide.roles.duel.2': 'Your name appears on the shared result',
  'guide.roles.duel.3': 'With one shared link, nobody joins after the start',

  'guide.modes.staffed.title': 'Staffed room',
  'guide.modes.staffed.body': 'Staff run the draft. Ask them to fix a mistake.',
  'guide.modes.selfService.title': 'Self-service room',
  'guide.modes.selfService.body': 'Starts when both are ready. Undo needs the opponent’s OK.',

  // Section: special turns
  'guide.special.title': 'Turns you may also see',
  'guide.special.choice.title': 'Choice card',
  'guide.special.choice.body': 'Choose who goes first, or who plays killer first.',
  'guide.special.rights.title': 'Secret request',
  'guide.special.rights.body': 'Both teams choose in secret. Revealed together.',
  'guide.special.maps.title': 'Maps and sides',
  'guide.special.maps.body': 'Shown on each set and killer.',

  // Section: FAQ
  'guide.faq.title': 'Common questions',
  'guide.faq.1.q': 'Does tapping a killer lock it in?',
  'guide.faq.1.a': 'No. Only the confirm button does.',
  'guide.faq.2.q': 'We confirmed the wrong killer.',
  'guide.faq.2.a': 'Press “Request undo”, or ask staff in a staffed room.',
  'guide.faq.3.q': 'What happens when the timer hits 0:00?',
  'guide.faq.3.a': 'You get a warning. Nothing is skipped or chosen for you.',
  'guide.faq.4.q': 'I got disconnected.',
  'guide.faq.4.a': 'Reopen the room in the same browser and you are back in.',
  'guide.faq.5.q': 'Does my language setting affect others?',
  'guide.faq.5.a': 'No. It only changes your own screen.',
  'guide.faq.6.q': 'How do I avoid missing my turn?',
  'guide.faq.6.a': 'Turn on notification sounds in the room header.',

  // Footer CTA
  'guide.footer.title': 'Ready to try it out?',
};

export const guideJa: Record<keyof typeof guideEn, string> = {
  'guide.nav': '使い方',
  'guide.pageTitle': 'プレイヤー向け使い方ガイド',
  'guide.title': '使い方ガイド',
  'guide.summary': '対戦相手とリアルタイムでキラーをバン＆ピック。登録不要、リンクだけで参加できます。',
  'guide.tryCta': '1分でお試しドラフトを触ってみる',
  'guide.try.heading': '触ってみるのが一番の近道',
  'guide.try.time': '約1分',
  'guide.try.bot': 'Bot相手',
  'guide.try.noRoom': 'ルーム作成不要',

  // Section: 4-step flow
  'guide.flow.title': 'ドラフトは4ステップ',
  'guide.flow.1.title': '招待リンクを\u200b開く',
  'guide.flow.1.body': '名前を入力するだけで参加できます。',
  'guide.flow.2.title': 'キャプテンになって\u200b準備完了',
  'guide.flow.2.body': 'キャプテンは各チーム1人。1v1は準備完了だけでOK。',
  'guide.flow.3.title': 'キラーを選んで\u200b確定',
  'guide.flow.3.body': '確定ボタンを押すまで決定されません。',
  'guide.flow.4.title': '結果を\u200b共有',
  'guide.flow.4.body': '結果を確定したら、画像やリンクで共有できます。',
  'guide.mock.killer': 'トラッパー',
  'guide.mock.name': '名前',

  // Section: roles & room modes
  'guide.roles.title': 'できること・できないこと',
  'guide.roles.captain.tab': 'キャプテン',
  'guide.roles.captain.1': 'チームを代表してバン・ピック',
  'guide.roles.captain.2': '選択中のキラーは味方にも見える',
  'guide.roles.captain.3': 'キャプテンはいつでも交代できる',
  'guide.roles.member.tab': 'メンバー',
  'guide.roles.member.1': 'ドラフトをリアルタイムで見られる',
  'guide.roles.member.2': 'バン・ピックの操作はできない',
  'guide.roles.member.3': 'キャプテンが切断したら引き継げる',
  'guide.roles.duel.tab': '1v1 プレイヤー',
  'guide.roles.duel.1': 'キャプテン操作なしですぐ始められる',
  'guide.roles.duel.2': '入力した名前は共有される結果に載る',
  'guide.roles.duel.3': '共通リンクの場合、開始後は参加できない',

  'guide.modes.staffed.title': 'スタッフあり',
  'guide.modes.staffed.body': 'スタッフが進行します。修正はスタッフに依頼してください。',
  'guide.modes.selfService.title': 'セルフサービス',
  'guide.modes.selfService.body': '両者の準備完了で開始。取り消しには相手の承認が必要です。',

  // Section: special turns
  'guide.special.title': 'こんな手番もあります',
  'guide.special.choice.title': '選択カード',
  'guide.special.choice.body': '先攻・後攻や、先にキラーをプレイする側を選びます。',
  'guide.special.rights.title': '権利リクエスト',
  'guide.special.rights.body': '両チームが非公開で選び、同時に公開されます。',
  'guide.special.maps.title': 'マップと開始陣営',
  'guide.special.maps.body': '各セットとキラーに表示されます。',

  // Section: FAQ
  'guide.faq.title': 'よくある質問',
  'guide.faq.1.q': 'キラーをタップしたらすぐ確定しますか？',
  'guide.faq.1.a': 'いいえ。確定ボタンを押すまで決まりません。',
  'guide.faq.2.q': '間違ったキラーを確定してしまったら？',
  'guide.faq.2.a': '「取り消しをリクエスト」を押すか、スタッフありのルームではスタッフに依頼してください。',
  'guide.faq.3.q': 'タイマーが0:00になるとどうなりますか？',
  'guide.faq.3.a': '警告が出るだけで、スキップや自動選択はありません。',
  'guide.faq.4.q': '途中で接続が切れてしまったら？',
  'guide.faq.4.a': '同じブラウザでルームを開き直せば復帰できます。',
  'guide.faq.5.q': '言語を切り替えると他の人にも影響しますか？',
  'guide.faq.5.a': 'いいえ。切り替わるのは自分の画面だけです。',
  'guide.faq.6.q': '手番を見逃さないコツは？',
  'guide.faq.6.a': 'ルーム画面のヘッダーで「通知音」をオンにしましょう。',

  // Footer CTA
  'guide.footer.title': '実際の画面で試してみましょう',
};
