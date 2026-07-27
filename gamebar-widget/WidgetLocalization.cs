using System;
using System.Globalization;
using System.Linq;
using Windows.Globalization;

namespace XiaoBenBenGameBar
{
    internal static class WidgetLocalization
    {
        private static readonly string Locale = ResolveLocale();

        private static string ResolveLocale()
        {
            var language = ApplicationLanguages.Languages.FirstOrDefault() ?? "en";
            var normalized = language.ToLowerInvariant();
            if (normalized.StartsWith("zh-hant") || normalized.StartsWith("zh-tw") || normalized.StartsWith("zh-hk")) return "zh-TW";
            if (normalized.StartsWith("zh")) return "zh-CN";
            if (normalized.StartsWith("ko")) return "ko-KR";
            if (normalized.StartsWith("vi")) return "vi-VN";
            if (normalized.StartsWith("pt")) return "pt-BR";
            if (normalized.StartsWith("ja")) return "ja-JP";
            return "en";
        }

        private static string Pick(string en, string zhCn, string zhTw, string ko, string vi, string ptBr, string ja)
        {
            switch (Locale)
            {
                case "zh-CN": return zhCn;
                case "zh-TW": return zhTw;
                case "ko-KR": return ko;
                case "vi-VN": return vi;
                case "pt-BR": return ptBr;
                case "ja-JP": return ja;
                default: return en;
            }
        }

        public static string AppName => Locale.StartsWith("zh", StringComparison.Ordinal) ? "小本本" : "XiaoBenBen";
        public static string Waiting => Pick("Waiting for the current roster...", "等待当前对局名单...", "等待目前對局名單...", "현재 명단을 기다리는 중...", "Đang chờ danh sách hiện tại...", "Aguardando a equipe atual...", "現在の名簿を待っています...");
        public static string Roster => Pick("Current roster", "本局玩家", "本局玩家", "현재 명단", "Người chơi hiện tại", "Equipe atual", "現在のプレイヤー");
        public static string SelectPlayer => Pick("Select a player", "选择一个玩家", "選擇一名玩家", "플레이어 선택", "Chọn người chơi", "Selecione um jogador", "プレイヤーを選択");
        public static string SelectHint => Pick("Select a player on the left to review earlier notes.", "点左侧玩家查看历史评价。", "點左側玩家查看過去評價。", "왼쪽 플레이어를 선택해 이전 메모를 확인하세요.", "Chọn người chơi bên trái để xem ghi chú cũ.", "Selecione à esquerda para ver notas anteriores.", "左のプレイヤーを選んで過去メモを確認します。");
        public static string OpenHint => Pick("Open with Win+G when needed; pinning is optional.", "需要时按 Win+G 查看，无需固定。", "需要時按 Win+G 查看，不必固定。", "필요할 때 Win+G로 열 수 있으며 고정은 선택 사항입니다.", "Mở bằng Win+G khi cần; không bắt buộc ghim.", "Abra com Win+G quando precisar; fixar é opcional.", "必要なとき Win+G で開き、固定は任意です。");
        public static string NoData => Pick("No data has arrived from the desktop app yet.", "还没有收到小本本主程序的数据。", "尚未收到小本本主程式的資料。", "데스크톱 앱 데이터가 아직 없습니다.", "Chưa nhận được dữ liệu từ ứng dụng máy tính.", "Ainda não há dados do aplicativo principal.", "デスクトップアプリからのデータはまだありません。");
        public static string IdentityPending => Pick("Riot ID is not available yet", "Riot ID 暂未公开", "Riot ID 尚未公開", "Riot ID가 아직 공개되지 않음", "Riot ID chưa hiển thị", "Riot ID ainda indisponível", "Riot ID はまだ非公開");
        public static string ReadFailed => Pick("Could not read data", "读取失败", "讀取失敗", "데이터 읽기 실패", "Không đọc được dữ liệu", "Falha ao ler dados", "データを読み込めません");
        public static string Ally => Pick("Ally", "我方", "我方", "아군", "Đồng minh", "Aliado", "味方");
        public static string Enemy => Pick("Enemy", "敌方", "敵方", "적군", "Đối thủ", "Inimigo", "敵");
        public static string Up => Pick("Good", "夯", "讚", "좋음", "Tốt", "Bom", "良い");
        public static string Down => Pick("Avoid", "拉", "踩", "피함", "Tránh", "Evitar", "避ける");
        public static string Notes => Pick("notes", "条评价", "筆評價", "개 메모", "ghi chú", "notas", "件");
        public static string NoComment => Pick("No text note.", "没有写评价。", "沒有文字評價。", "텍스트 메모 없음.", "Không có ghi chú.", "Sem nota de texto.", "テキストメモなし。");
        public static string PreviousNotes => Pick("Previous notes", "历史评价", "歷史評價", "이전 메모", "Ghi chú trước", "Notas anteriores", "過去のメモ");
        public static string Match => Pick("Match", "对局", "對局", "경기", "Trận", "Partida", "試合");

        public static string RosterSummary(int totalPlayers, int hitCount)
        {
            return Pick(
                $"Current roster · {totalPlayers} players · {hitCount} recorded",
                $"本局玩家 · {totalPlayers} 人 · 命中 {hitCount} 人",
                $"本局玩家 · {totalPlayers} 人 · 命中 {hitCount} 人",
                $"현재 명단 · {totalPlayers}명 · 기록 {hitCount}명",
                $"Danh sách · {totalPlayers} người · đã ghi {hitCount}",
                $"Equipe · {totalPlayers} jogadores · {hitCount} registrados",
                $"現在の名簿 · {totalPlayers}人 · 記録あり {hitCount}人");
        }

        public static string CompactSummary(int totalPlayers, int hitCount)
        {
            return Pick(
                $"{totalPlayers} players · {hitCount} recorded",
                $"{totalPlayers} 人 · 命中 {hitCount} 人",
                $"{totalPlayers} 人 · 命中 {hitCount} 人",
                $"{totalPlayers}명 · 기록 {hitCount}명",
                $"{totalPlayers} người · đã ghi {hitCount}",
                $"{totalPlayers} jogadores · {hitCount} registrados",
                $"{totalPlayers}人 · 記録あり {hitCount}人");
        }

        public static string SelectedMeta(string team, int likes, int dislikes, int historyCount)
        {
            return $"{team} · {likes} {Up} · {dislikes} {Down} · {historyCount} {Notes}";
        }

        public static string FormatMatchTime(string value)
        {
            if (!long.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var millis) || millis < 1000000000)
            {
                return value;
            }
            return DateTimeOffset.FromUnixTimeMilliseconds(millis).ToLocalTime().ToString("M/d HH:mm", CultureInfo.InvariantCulture);
        }
    }
}
