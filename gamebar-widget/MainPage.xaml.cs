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
using Windows.UI.Xaml.Documents;
using Windows.UI.Xaml.Media;

namespace XiaoBenBenGameBar
{
    public sealed partial class MainPage : Page
    {
        private readonly DispatcherTimer refreshTimer = new DispatcherTimer();
        private readonly List<GameBarPlayer> currentPlayers = new List<GameBarPlayer>();
        private string selectedRiotId = "";

        public MainPage()
        {
            InitializeComponent();
            refreshTimer.Interval = TimeSpan.FromSeconds(2);
            refreshTimer.Tick += async (_, __) => await RefreshStateAsync();
            Loaded += async (_, __) =>
            {
                await RefreshStateAsync();
                refreshTimer.Start();
            };
            Unloaded += (_, __) => refreshTimer.Stop();
        }

        private async System.Threading.Tasks.Task RefreshStateAsync()
        {
            try
            {
                var folder = ApplicationData.Current.LocalFolder;
                var file = await folder.GetFileAsync("gamebar-state.json");
                var json = await FileIO.ReadTextAsync(file);
                RenderState(ParseState(json));
            }
            catch (FileNotFoundException)
            {
                RenderEmpty("还没有收到小本本主程序的数据。");
            }
            catch (Exception ex)
            {
                RenderEmpty("读取失败：" + ex.Message);
            }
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
                    player.TeamLabel = "敌方";
                    player.Team = "enemy";
                }
            }

            var ordered = players
                .Select((player, index) => new { player, index })
                .OrderBy(item => item.player.Team == "enemy" ? 1 : 0)
                .ThenBy(item => item.index)
                .Select(item => item.player)
                .ToList();

            currentPlayers.Clear();
            currentPlayers.AddRange(ordered);

            var hitCount = state.HitCount > 0
                ? state.HitCount
                : ordered.Count(player => player.HistoryCount > 0 || player.Likes > 0 || player.Dislikes > 0);
            var totalPlayers = state.TotalPlayers > 0 ? state.TotalPlayers : ordered.Count;

            SubtitleText.Text = string.IsNullOrWhiteSpace(state.GameTime)
                ? $"当前对局 · {totalPlayers} 人 · {hitCount} 人有记录"
                : $"{state.GameTime} · {hitCount} 人有记录";
            StatusText.Text = string.IsNullOrWhiteSpace(state.Status)
                ? "按 Win+G 打开查看；无需固定，避免挡视野。"
                : state.Status;

            var selected = ordered.FirstOrDefault(player => player.RiotId == selectedRiotId)
                ?? ordered.FirstOrDefault(player => player.HistoryCount > 0 || player.Likes > 0 || player.Dislikes > 0)
                ?? ordered.FirstOrDefault();

            RenderPlayerList(selected);
            RenderSelectedPlayer(selected);
        }

        private void RenderPlayerList(GameBarPlayer selected)
        {
            PlayerStack.Children.Clear();
            RenderTeam("己方队伍", currentPlayers.Where(player => player.Team != "enemy"), selected);
            RenderTeam("敌方队伍", currentPlayers.Where(player => player.Team == "enemy"), selected);
        }

        private void RenderTeam(string title, IEnumerable<GameBarPlayer> players, GameBarPlayer selected)
        {
            var teamPlayers = players.ToList();
            if (teamPlayers.Count == 0) return;

            var header = new Grid { Margin = new Thickness(2, 1, 2, 3), Height = 21 };
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            header.Children.Add(new TextBlock
            {
                VerticalAlignment = VerticalAlignment.Center,
                Foreground = new SolidColorBrush(Color.FromArgb(255, 244, 204, 118)),
                FontSize = 12,
                FontWeight = Windows.UI.Text.FontWeights.SemiBold,
                Text = title
            });
            var count = new TextBlock
            {
                VerticalAlignment = VerticalAlignment.Center,
                Foreground = new SolidColorBrush(Color.FromArgb(255, 143, 161, 175)),
                FontSize = 11,
                Text = teamPlayers.Count.ToString()
            };
            Grid.SetColumn(count, 1);
            header.Children.Add(count);
            PlayerStack.Children.Add(header);

            foreach (var player in teamPlayers)
            {
                var button = new Button
                {
                    Tag = player,
                    Padding = new Thickness(0),
                    Margin = new Thickness(0, 0, 0, 3),
                    Height = 39,
                    HorizontalAlignment = HorizontalAlignment.Stretch,
                    HorizontalContentAlignment = HorizontalAlignment.Stretch,
                    Background = new SolidColorBrush(player.RiotId == selected?.RiotId ? Color.FromArgb(210, 71, 48, 20) : Color.FromArgb(190, 13, 21, 32)),
                    BorderBrush = new SolidColorBrush(player.RiotId == selected?.RiotId ? Color.FromArgb(255, 244, 204, 118) : Color.FromArgb(110, 185, 144, 70)),
                    BorderThickness = new Thickness(1)
                };
                button.Click += PlayerButton_Click;

                var panel = new Grid { Margin = new Thickness(9, 0, 9, 0) };
                panel.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                panel.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                panel.Children.Add(new TextBlock
                {
                    VerticalAlignment = VerticalAlignment.Center,
                    Foreground = new SolidColorBrush(Color.FromArgb(255, 255, 244, 221)),
                    FontSize = 13,
                    FontWeight = Windows.UI.Text.FontWeights.SemiBold,
                    Text = GetDisplayRiotId(player),
                    TextTrimming = Windows.UI.Xaml.TextTrimming.CharacterEllipsis
                });
                var summary = MakeVoteSummary(player.Likes, player.Dislikes, 11);
                summary.VerticalAlignment = VerticalAlignment.Center;
                Grid.SetColumn(summary, 1);
                panel.Children.Add(summary);

                button.Content = panel;
                PlayerStack.Children.Add(button);
            }
        }

        private static TextBlock MakeVoteSummary(int likes, int dislikes, double fontSize)
        {
            var muted = new SolidColorBrush(Color.FromArgb(255, 157, 175, 190));
            var highlight = new SolidColorBrush(Color.FromArgb(255, 255, 205, 91));
            var text = new TextBlock { FontSize = fontSize, Foreground = muted };
            text.Inlines.Add(new Run { Text = likes.ToString(), Foreground = likes > 0 ? highlight : muted, FontWeight = likes > 0 ? Windows.UI.Text.FontWeights.Bold : Windows.UI.Text.FontWeights.Normal });
            text.Inlines.Add(new Run { Text = "夯  " });
            text.Inlines.Add(new Run { Text = dislikes.ToString(), Foreground = dislikes > 0 ? highlight : muted, FontWeight = dislikes > 0 ? Windows.UI.Text.FontWeights.Bold : Windows.UI.Text.FontWeights.Normal });
            text.Inlines.Add(new Run { Text = "拉" });
            return text;
        }

        private static string GetDisplayRiotId(GameBarPlayer player)
        {
            if (!string.IsNullOrWhiteSpace(player.RiotId)) return player.RiotId;
            return (player.Name ?? "") + (player.Tag ?? "");
        }

        private void PlayerButton_Click(object sender, RoutedEventArgs e)
        {
            if (sender is Button button && button.Tag is GameBarPlayer player)
            {
                selectedRiotId = player.RiotId ?? "";
                RenderPlayerList(player);
                RenderSelectedPlayer(player);
            }
        }

        private void RenderSelectedPlayer(GameBarPlayer player)
        {
            HistoryStack.Children.Clear();
            if (player == null)
            {
                SelectedName.Text = "选择一个玩家";
                SelectedMeta.Text = "点左侧玩家查看历史评价。";
                return;
            }

            SelectedName.Text = GetDisplayRiotId(player);
            SelectedMeta.Text = $"{player.TeamLabel} · {player.Likes}夯 · {player.Dislikes}拉";
            var history = player.History ?? new List<GameBarHistoryItem>();
            if (history.Count == 0)
            {
                return;
            }

            foreach (var item in history)
            {
                HistoryStack.Children.Add(MakeHistoryBlock(item.DisplayLabel, item.VoteText, item.Text));
            }
        }

        private UIElement MakeHistoryBlock(string title, string vote, string body)
        {
            var border = new Border
            {
                Margin = new Thickness(0, 0, 0, 8),
                Padding = new Thickness(11, 9, 11, 9),
                BorderBrush = new SolidColorBrush(Color.FromArgb(110, 185, 144, 70)),
                BorderThickness = new Thickness(1),
                Background = new SolidColorBrush(Color.FromArgb(200, 16, 25, 35))
            };
            var panel = new StackPanel();
            var top = new Grid();
            top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            top.Children.Add(new TextBlock
            {
                Foreground = new SolidColorBrush(Color.FromArgb(255, 244, 204, 118)),
                FontSize = 13,
                FontWeight = Windows.UI.Text.FontWeights.SemiBold,
                Text = title
            });
            var voteText = new TextBlock
            {
                Foreground = new SolidColorBrush(Color.FromArgb(255, 175, 192, 206)),
                FontSize = 12,
                Text = vote
            };
            Grid.SetColumn(voteText, 1);
            top.Children.Add(voteText);
            panel.Children.Add(top);
            panel.Children.Add(new TextBlock
            {
                Margin = new Thickness(0, 6, 0, 0),
                Foreground = new SolidColorBrush(Color.FromArgb(255, 233, 240, 246)),
                FontSize = 13,
                Text = string.IsNullOrWhiteSpace(body) ? "没有写评价。" : body,
                TextWrapping = TextWrapping.Wrap
            });
            border.Child = panel;
            return border;
        }

        private void RenderEmpty(string message)
        {
            currentPlayers.Clear();
            PlayerStack.Children.Clear();
            HistoryStack.Children.Clear();
            SubtitleText.Text = "等待当前对局名单...";
            SelectedName.Text = "选择一个玩家";
            SelectedMeta.Text = "点左侧玩家查看历史评价。";
            StatusText.Text = message;
        }
    }
}
