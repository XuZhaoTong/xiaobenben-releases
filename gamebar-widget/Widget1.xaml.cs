using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using Windows.Storage;
using Windows.UI;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;
using Windows.UI.Xaml.Media;
using Windows.UI.Xaml.Media.Imaging;

namespace XiaoBenBenGameBar
{
    public sealed partial class Widget1 : Page
    {
        private readonly DispatcherTimer refreshTimer = new DispatcherTimer();
        private string selectedRiotId = "";
        private string lastRenderedPayload = "";
        private bool refreshInProgress;

        public Widget1()
        {
            InitializeComponent();
            AppNameText.Text = WidgetLocalization.AppName;
            SubtitleText.Text = WidgetLocalization.Waiting;
            RosterTitle.Text = WidgetLocalization.Roster;
            SelectedName.Text = WidgetLocalization.SelectPlayer;
            SelectedMeta.Text = WidgetLocalization.SelectHint;
            StatusText.Text = WidgetLocalization.OpenHint;
            refreshTimer.Interval = TimeSpan.FromSeconds(2);
            refreshTimer.Tick += async (_, __) => await RefreshStateAsync();
            Loaded += async (_, __) =>
            {
                await RefreshStateAsync();
                refreshTimer.Start();
            };
            Unloaded += (_, __) => refreshTimer.Stop();
        }

        private void PlayerList_SelectionChanged(object sender, SelectionChangedEventArgs e)
        {
            if (PlayerList.SelectedItem is GameBarPlayer player)
            {
                selectedRiotId = player.RiotId ?? "";
                RenderSelectedPlayer(player);
            }
        }

        private async System.Threading.Tasks.Task RefreshStateAsync()
        {
            if (refreshInProgress)
            {
                return;
            }
            refreshInProgress = true;
            try
            {
                var folder = ApplicationData.Current.LocalFolder;
                var file = await folder.GetFileAsync("gamebar-state.json");
                var json = await FileIO.ReadTextAsync(file);
                if (string.Equals(json, lastRenderedPayload, StringComparison.Ordinal))
                {
                    return;
                }
                var state = ParseState(json);
                RenderState(state);
                lastRenderedPayload = json;
            }
            catch (FileNotFoundException)
            {
                RenderTransientFailure("missing", WidgetLocalization.NoData);
            }
            catch (Exception ex)
            {
                RenderTransientFailure("error:" + ex.Message, WidgetLocalization.ReadFailed + ": " + ex.Message);
            }
            finally
            {
                refreshInProgress = false;
            }
        }

        private void RenderTransientFailure(string key, string message)
        {
            // Keep the last valid roster when the writer is replacing the state file.
            if (!string.IsNullOrEmpty(lastRenderedPayload) && !lastRenderedPayload.StartsWith("__empty__:", StringComparison.Ordinal))
            {
                return;
            }
            RenderEmptyOnce(key, message);
        }

        private void RenderEmptyOnce(string key, string message)
        {
            var payload = "__empty__:" + key;
            if (string.Equals(payload, lastRenderedPayload, StringComparison.Ordinal))
            {
                return;
            }
            RenderEmpty(message);
            lastRenderedPayload = payload;
        }

        private static GameBarState ParseState(string json)
        {
            using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(json)))
            {
                var serializer = new DataContractJsonSerializer(typeof(GameBarState));
                return serializer.ReadObject(stream) as GameBarState ?? new GameBarState();
            }
        }

        private void RenderState(GameBarState state)
        {
            var players = state.Players ?? new List<GameBarPlayer>();
            if (players.Count == 0 && state.Enemies != null)
            {
                players = state.Enemies;
                foreach (var player in players)
                {
                    player.Team = "enemy";
                }
            }
            if (players.Count == 0)
            {
                RenderEmpty(string.IsNullOrWhiteSpace(state.Status) ? WidgetLocalization.NoData : state.Status);
                return;
            }
            foreach (var player in players)
            {
                player.TeamLabel = player.Team == "enemy" ? WidgetLocalization.Enemy : WidgetLocalization.Ally;
                if (string.IsNullOrWhiteSpace(player.AvatarSource))
                {
                    player.AvatarSource = "ms-appx:///Assets/Square44x44Logo.targetsize-48.png";
                }
            }

            var ordered = players
                .OrderBy(player => player.Team == "enemy" ? 1 : 0)
                .ThenByDescending(player => player.HistoryCount)
                .ThenBy(player => player.RiotId)
                .ToList();

            PlayerList.ItemsSource = ordered;
            var hitCount = state.HitCount > 0
                ? state.HitCount
                : ordered.Count(player => player.HistoryCount > 0 || player.Likes > 0 || player.Dislikes > 0);
            var totalPlayers = state.TotalPlayers > 0 ? state.TotalPlayers : ordered.Count;

            RosterTitle.Text = WidgetLocalization.RosterSummary(totalPlayers, hitCount);
            SubtitleText.Text = string.IsNullOrWhiteSpace(state.GameTime)
                ? WidgetLocalization.CompactSummary(totalPlayers, hitCount)
                : state.GameTime + " · " + WidgetLocalization.CompactSummary(totalPlayers, hitCount);
            StatusText.Text = WidgetLocalization.OpenHint;

            var selected = ordered.FirstOrDefault(player => player.RiotId == selectedRiotId)
                ?? ordered.FirstOrDefault(player => player.HistoryCount > 0 || player.Likes > 0 || player.Dislikes > 0)
                ?? ordered.FirstOrDefault();
            PlayerList.SelectedItem = selected;
            RenderSelectedPlayer(selected);
        }

        private void RenderSelectedPlayer(GameBarPlayer player)
        {
            if (player == null)
            {
                SelectedName.Text = WidgetLocalization.SelectPlayer;
                SelectedMeta.Text = WidgetLocalization.SelectHint;
                SelectedAvatar.Source = null;
                HistoryList.ItemsSource = new List<GameBarHistoryItem>();
                return;
            }

            SelectedName.Text = player.RiotId;
            SelectedMeta.Text = player.Identifiable
                ? WidgetLocalization.SelectedMeta(player.TeamLabel, player.Likes, player.Dislikes, player.HistoryCount)
                : player.TeamLabel + " · " + WidgetLocalization.IdentityPending;
            SelectedAvatar.Source = new BitmapImage(new Uri(player.AvatarSource));
            var history = player.History ?? new List<GameBarHistoryItem>();
            HistoryList.ItemsSource = history;
        }

        private void RenderEmpty(string message)
        {
            PlayerList.ItemsSource = new List<GameBarPlayer>();
            HistoryList.ItemsSource = new List<GameBarHistoryItem>();
            SubtitleText.Text = WidgetLocalization.Waiting;
            RosterTitle.Text = WidgetLocalization.Roster;
            SelectedName.Text = WidgetLocalization.SelectPlayer;
            SelectedMeta.Text = WidgetLocalization.SelectHint;
            SelectedAvatar.Source = null;
            StatusText.Text = message;
        }
    }

    [DataContract]
    public sealed class GameBarState
    {
        [DataMember(Name = "gameTime")]
        public string GameTime { get; set; }

        [DataMember(Name = "status")]
        public string Status { get; set; }

        [DataMember(Name = "hitCount")]
        public int HitCount { get; set; }

        [DataMember(Name = "totalPlayers")]
        public int TotalPlayers { get; set; }

        [DataMember(Name = "players")]
        public List<GameBarPlayer> Players { get; set; }

        [DataMember(Name = "enemies")]
        public List<GameBarPlayer> Enemies { get; set; }
    }

    [DataContract]
    public sealed class GameBarPlayer
    {
        [DataMember(Name = "name")]
        public string Name { get; set; }

        [DataMember(Name = "tag")]
        public string Tag { get; set; }

        [DataMember(Name = "riotId")]
        public string RiotId { get; set; }

        [DataMember(Name = "champion")]
        public string Champion { get; set; }

        [DataMember(Name = "avatarSource")]
        public string AvatarSource { get; set; }

        [DataMember(Name = "team")]
        public string Team { get; set; }

        [DataMember(Name = "teamLabel")]
        public string TeamLabel { get; set; }

        [DataMember(Name = "identifiable")]
        public bool Identifiable { get; set; }

        public string DisplayTeamLabel => Identifiable
            ? TeamLabel
            : TeamLabel + " · " + WidgetLocalization.IdentityPending;

        [DataMember(Name = "likes")]
        public int Likes { get; set; }

        [DataMember(Name = "dislikes")]
        public int Dislikes { get; set; }

        [DataMember(Name = "historyCount")]
        public int HistoryCount { get; set; }

        [DataMember(Name = "latestText")]
        public string LatestText { get; set; }

        [DataMember(Name = "history")]
        public List<GameBarHistoryItem> History { get; set; }

        public SolidColorBrush LikesBrush => new SolidColorBrush(
            Likes > 0 ? Color.FromArgb(255, 244, 204, 118) : Color.FromArgb(255, 143, 161, 175));

        public SolidColorBrush DislikesBrush => new SolidColorBrush(
            Dislikes > 0 ? Color.FromArgb(255, 230, 104, 96) : Color.FromArgb(255, 143, 161, 175));

        public string UpSuffix => " " + WidgetLocalization.Up + " · ";

        public string DownSuffix => " " + WidgetLocalization.Down;
    }

    [DataContract]
    public sealed class GameBarHistoryItem
    {
        [DataMember(Name = "gameLabel")]
        public string GameLabel { get; set; }

        [DataMember(Name = "rating")]
        public int Rating { get; set; }

        [DataMember(Name = "label")]
        public string Label { get; set; }

        [DataMember(Name = "text")]
        public string Text { get; set; }

        public string DisplayLabel => FormatGameLabel(GameLabel);

        public string VoteText
        {
            get
            {
                if (Rating > 0) return WidgetLocalization.Up;
                if (Rating < 0) return WidgetLocalization.Down;
                return string.IsNullOrWhiteSpace(Label) ? "" : Label;
            }
        }

        private static string FormatGameLabel(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return WidgetLocalization.PreviousNotes;
            const string simplifiedPrefix = "对局 ";
            const string traditionalPrefix = "對局 ";
            if (value.StartsWith(simplifiedPrefix, StringComparison.Ordinal) || value.StartsWith(traditionalPrefix, StringComparison.Ordinal))
            {
                var prefixLength = value.StartsWith(simplifiedPrefix, StringComparison.Ordinal) ? simplifiedPrefix.Length : traditionalPrefix.Length;
                var raw = value.Substring(prefixLength);
                var formatted = WidgetLocalization.FormatMatchTime(raw);
                return WidgetLocalization.Match + " " + formatted;
            }
            return WidgetLocalization.FormatMatchTime(value);
        }
    }
}
