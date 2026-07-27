(function initMockData() {
  const packs = {
    "zh-CN": {
      names: ["示例玩家甲", "示例玩家乙", "示例玩家丙", "示例玩家丁", "示例玩家戊", "示例玩家己", "示例玩家庚", "示例玩家辛", "示例玩家壬"],
      comments: [
        [-1, "前期一直压线不做视野，连续被抓了三次。"],
        [-1, "逆风后开始打字甩锅，关键团也不跟。"],
        [1, "补位后愿意沟通，资源团也会提前到。"],
        [-1, "大龙前没传送还在单带，决定胜负的团少一个人。"],
        [1, "逆风没摆烂，守高地那几波处理得不错。"],
        [-1, "信号发得很多，但几次判断都把队友带偏了。"],
        [1, "对线稳，愿意把经济让给核心输出位。"],
        [1, "开团前会等队友，关键控制给得很准。"],
        [-1, "抢位置后熟练度明显不够，整局节奏很乱。"],
        [1, "团战站位清楚，最后一波残局收得很稳。"],
      ],
    },
    "zh-TW": {
      names: ["範例玩家甲", "範例玩家乙", "範例玩家丙", "範例玩家丁", "範例玩家戊", "範例玩家己", "範例玩家庚", "範例玩家辛", "範例玩家壬"],
      comments: [
        [-1, "前期一直推線不做視野，連續被抓三次。"],
        [-1, "逆風後開始怪隊友，關鍵團戰也沒跟。"],
        [1, "補位後願意溝通，資源團也會提早到。"],
        [-1, "巴龍前沒傳送還在單帶，關鍵團少一個人。"],
        [1, "逆風沒有放棄，守高地幾波處理得不錯。"],
        [-1, "訊號很多，但幾次判斷都把隊友帶偏。"],
        [1, "對線穩，也願意把經濟讓給核心輸出。"],
        [1, "開戰前會等隊友，關鍵控制給得很準。"],
        [-1, "搶位置後熟練度不足，整局節奏很亂。"],
        [1, "團戰站位清楚，最後一波收得很穩。"],
      ],
    },
    en: {
      names: ["SamplePlayerA", "SamplePlayerB", "SamplePlayerC", "SamplePlayerD", "SamplePlayerE", "SamplePlayerF", "SamplePlayerG", "SamplePlayerH", "SamplePlayerI"],
      comments: [
        [-1, "Kept shoving without vision and got caught three times."],
        [-1, "Started blaming the team after falling behind and skipped key fights."],
        [1, "Filled the role, communicated, and arrived early for objectives."],
        [-1, "Stayed in side lane without teleport before the deciding Baron fight."],
        [1, "Did not give up in a losing game and defended the base well."],
        [-1, "Made constant calls, but several were late and misled the team."],
        [1, "Laning was stable and they gave farm to the main carry."],
        [1, "Waited for teammates before engaging and landed key crowd control."],
        [-1, "Took the contested role, looked unfamiliar, and disrupted the game."],
        [1, "Positioned well in teamfights and closed out the final fight."],
      ],
    },
    "ko-KR": {
      names: ["샘플플레이어A", "샘플플레이어B", "샘플플레이어C", "샘플플레이어D", "샘플플레이어E", "샘플플레이어F", "샘플플레이어G", "샘플플레이어H", "샘플플레이어I"],
      comments: [
        [-1, "시야 없이 계속 라인을 밀다가 세 번 연속 잡혔다."],
        [-1, "불리해진 뒤 팀 탓을 하며 중요한 한타에도 오지 않았다."],
        [1, "포지션을 양보하고 소통했으며 오브젝트 전에 먼저 왔다."],
        [-1, "텔레포트 없이 사이드에 남아 바론 한타를 4대5로 만들었다."],
        [1, "불리해도 포기하지 않고 수비를 차분하게 했다."],
        [-1, "콜은 많았지만 늦거나 틀린 판단으로 팀을 흔들었다."],
        [1, "라인전이 안정적이고 핵심 딜러에게 자원을 양보했다."],
        [1, "팀을 기다린 뒤 진입했고 중요한 군중 제어를 잘 맞혔다."],
        [-1, "포지션을 가져간 뒤 숙련도가 부족해 경기 흐름이 꼬였다."],
        [1, "한타 위치 선정이 좋았고 마지막 교전을 깔끔하게 마무리했다."],
      ],
    },
    "vi-VN": {
      names: ["NguoiChoiMauA", "NguoiChoiMauB", "NguoiChoiMauC", "NguoiChoiMauD", "NguoiChoiMauE", "NguoiChoiMauF", "NguoiChoiMauG", "NguoiChoiMauH", "NguoiChoiMauI"],
      comments: [
        [-1, "Liên tục đẩy cao không cắm mắt và bị bắt ba lần."],
        [-1, "Thua đường xong đổ lỗi cho đội và bỏ những pha giao tranh quan trọng."],
        [1, "Chấp nhận đổi vị trí, giao tiếp tốt và đến mục tiêu sớm."],
        [-1, "Không có dịch chuyển vẫn đi lẻ trước pha Baron quyết định."],
        [1, "Không bỏ cuộc khi bị dẫn trước và phòng thủ nhà chính tốt."],
        [-1, "Gọi rất nhiều nhưng vài quyết định sai đã kéo cả đội theo."],
        [1, "Đi đường ổn định và biết nhường tài nguyên cho chủ lực."],
        [1, "Chờ đủ đồng đội rồi mới mở giao tranh, khống chế rất chuẩn."],
        [-1, "Tranh vị trí nhưng thiếu kinh nghiệm khiến nhịp trận đấu rối."],
        [1, "Giữ vị trí tốt trong giao tranh và kết thúc pha cuối gọn gàng."],
      ],
    },
    "pt-BR": {
      names: ["JogadorExemploA", "JogadorExemploB", "JogadorExemploC", "JogadorExemploD", "JogadorExemploE", "JogadorExemploF", "JogadorExemploG", "JogadorExemploH", "JogadorExemploI"],
      comments: [
        [-1, "Avançou sem visão e foi pego três vezes seguidas."],
        [-1, "Começou a culpar o time depois de ficar atrás e faltou nas lutas."],
        [1, "Aceitou preencher a posição, comunicou bem e chegou cedo aos objetivos."],
        [-1, "Ficou na rota lateral sem teleporte antes da luta decisiva no Barão."],
        [1, "Não desistiu na desvantagem e defendeu a base com calma."],
        [-1, "Fez muitas chamadas, mas várias estavam atrasadas e confundiram o time."],
        [1, "Fase de rotas estável e soube ceder recursos para o carregador."],
        [1, "Esperou o time antes de iniciar e acertou os controles importantes."],
        [-1, "Disputou a posição sem domínio suficiente e bagunçou o ritmo da partida."],
        [1, "Posicionou bem nas lutas e fechou a última jogada com segurança."],
      ],
    },
    "ja-JP": {
      names: ["サンプルA", "サンプルB", "サンプルC", "サンプルD", "サンプルE", "サンプルF", "サンプルG", "サンプルH", "サンプルI"],
      comments: [
        [-1, "視界を取らずに押し続け、3回連続で捕まっていた。"],
        [-1, "不利になると味方を責め、重要な集団戦にも来なかった。"],
        [1, "ロールを譲って連携し、オブジェクト前に早めに集合した。"],
        [-1, "テレポートがないのにサイドに残り、バロン戦が4対5になった。"],
        [1, "劣勢でも諦めず、拠点防衛を落ち着いて処理した。"],
        [-1, "コールは多いが、遅い判断で何度か味方を巻き込んだ。"],
        [1, "レーンが安定していて、キャリーにリソースを譲っていた。"],
        [1, "味方を待ってから仕掛け、重要なCCを正確に当てた。"],
        [-1, "希望ロールを取ったが習熟度が低く、試合の流れが崩れた。"],
        [1, "集団戦の位置取りが良く、最後の戦闘を安定して締めた。"],
      ],
    },
  };

  window.XBB_MOCK_DATA = {
    get(locale) {
      return packs[locale] || packs.en;
    },
  };
})();
