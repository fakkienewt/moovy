import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, NavigationEnd } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ServiceGetData } from '../../Services/service-get-data';
import { ContentModel } from '../../Models/ContentModel';
import { FormsModule } from '@angular/forms';
import { ServiceState } from '../../Services/service-state';
import { NoticeModel } from '../../Models/NoticeModel';
import { CommentModel } from '../../Models/CommentModel';

@Component({
  selector: 'app-content-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './content-page.html',
  styleUrl: './content-page.scss'
})
export class ContentPage implements OnInit, OnDestroy {
  content: ContentModel | null = null;
  similar_movies: ContentModel[] = [];
  is_loading_content = true;
  is_loading_similar = false;
  skeleton_similar_items = Array.from({ length: 4 }, (_, i) => i);

  is_watching_now = false;
  is_later = false;
  is_watched = false;

  notices: NoticeModel[] = [];

  players: { name: string; url: string }[] = [];
  selected_player_index = 0;
  player_url: string | null = null;
  safe_player_url: SafeResourceUrl | null = null;
  is_player_loading = true;

  private navigation_subscription!: Subscription;
  private notice_timers = new Map<number, any>();
  private notice_id_counter = 0;
  private player_load_timer: any = null;

  private pending_notice: { title: string; text: string } | null = null;

  private player_msg_handler = (event: MessageEvent) => {
    let data: any = event.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { return; }
    }
    const type = data?.event || data?.type || data?.action;
    if (type === 'ready' || type === 'play' || type === 'loadedmetadata') {
      this.is_player_loading = false;
      this.ClearPlayerTimer();
    }
  };

  comments: CommentModel[] = [];
  comment_text = '';
  comment_page = 1;
  comments_per_page = 10;
  editing_comment_id: string | null = null;
  edit_comment_text = '';
  current_user_id: number | null = null;
  delete_comment_id: string | null = null;

  reply_to_comment_id: string | null = null;
  reply_to_author: string | null = null;

  private readonly NOTICE_LIMIT = 5;
  private readonly NOTICE_LIFETIME = 10000;
  private readonly NOTICE_LEAVE_DELAY = 280;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private service_get_data: ServiceGetData,
    private sanitizer: DomSanitizer,
    private service_state: ServiceState
  ) { }

  get NotFoundTitle(): string {
    const url_parts = this.router.url.split('/');
    const type = url_parts[2];
    if (type === 'tv-series') {
      return 'Сериал не найден';
    }
    return 'Фильм не найден';
  }

  ngOnInit(): void {
    this.navigation_subscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      this.HandleRoute();
    });

    window.addEventListener('message', this.player_msg_handler);

    this.HandleRoute();
  }

  ngOnDestroy(): void {
    if (this.navigation_subscription) {
      this.navigation_subscription.unsubscribe();
    }
    for (const timer of this.notice_timers.values()) {
      clearTimeout(timer);
    }
    this.notice_timers.clear();
    this.ClearPlayerTimer();
    window.removeEventListener('message', this.player_msg_handler);
  }

  private HandleRoute(): void {
    const url_parts = this.router.url.split('/');
    if (url_parts[1] === 'content' && url_parts[3]) {
      const type = url_parts[2];
      const content_id = +url_parts[3];

      if (!isNaN(content_id)) {
        this.LoadContent(content_id, type);
      }
    }
  }

  private BuildKey(type: string | undefined, id: number): string {
    let source = 'movies';
    if (type === 'tv-series') {
      source = 'tv-series';
    }
    return `${source}:${id}`;
  }

  LoadContent(content_id: number, type_from_route: string | null): void {
    window.scrollTo(0, 0);

    for (const timer of this.notice_timers.values()) {
      clearTimeout(timer);
    }
    this.notice_timers.clear();
    this.notices = [];
    this.pending_notice = null;

    this.ClearPlayerTimer();

    this.content = null;
    this.similar_movies = [];
    this.players = [];
    this.selected_player_index = 0;
    this.player_url = null;
    this.safe_player_url = null;
    this.is_player_loading = true;
    this.is_loading_content = true;

    let wanted_type: 'movie' | 'tv-series' = 'movie';
    if (type_from_route === 'tv-series') {
      wanted_type = 'tv-series';
    }

    this.service_get_data.GetContentById(content_id).subscribe({
      next: (data: any) => {
        this.is_loading_content = false;

        if (!data || !data.id) {
          this.content = null;
          this.similar_movies = [];
          this.is_player_loading = false;
          return;
        }

        const c: ContentModel = { ...data, type: data.type || wanted_type };

        if (!c.directors?.trim()) {
          c.directors = 'Неизвестно';
        }
        if (!c.actors?.trim()) {
          c.actors = 'Неизвестно';
        }
        if (!c.countries?.trim()) {
          c.countries = 'Неизвестно';
        }
        if (!c.genres?.trim()) {
          c.genres = 'Неизвестно';
        }
        if (!c.year) {
          c.year = 0;
        }

        this.content = c;
        this.similar_movies = (data.similar || []).map((s: any) => ({ ...s, type: c.type }));

        this.LoadPlayer(content_id);

        this.is_watching_now = false;
        this.is_later = false;
        this.is_watched = false;

        const user = this.service_state.GetCurrentUserData();
        const item_key = this.BuildKey(c.type, content_id);

        this.LoadComments(item_key);
        this.comment_text = '';
        this.editing_comment_id = null;
        this.delete_comment_id = null;
        this.CancelReply();
        this.current_user_id = user ? user.id : null;

        if (!user) {
          return;
        }

        this.service_get_data.GetUserMovieLists().subscribe({
          next: (state: any) => {
            this.is_watching_now = state.watching_now.includes(item_key);
            this.is_later = state.watch_later.includes(item_key);
            this.is_watched = state.watched.includes(item_key);
          },
          error: (error: any) => console.error('Не удалось получить состояние юзера:', error)
        });
      },
      error: (error: any) => {
        console.error('Ошибка загрузки контента:', error);
        this.is_loading_content = false;
        this.content = null;
        this.similar_movies = [];
        this.is_player_loading = false;
      }
    });
  }

  HandleImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image) {
      image.style.display = 'none';
    }
  }

  private ClearPlayerTimer(): void {
    if (this.player_load_timer) {
      clearTimeout(this.player_load_timer);
      this.player_load_timer = null;
    }
  }

  private StartPlayerLoadTimer(): void {
    this.ClearPlayerTimer();
    this.player_load_timer = setTimeout(() => {
      this.is_player_loading = false;
      this.player_load_timer = null;
    }, 4000);
  }

  LoadPlayer(content_id: number): void {
    this.is_player_loading = true;
    this.players = [];
    this.selected_player_index = 0;
    this.player_url = null;
    this.safe_player_url = null;

    this.service_get_data.GetPlayerLink(content_id).subscribe({
      next: (response: any) => {
        const raw_players = response?.players || [];
        this.players = raw_players.map((p: any) => ({
          name: p.name || 'Плеер',
          url: p.url || p,
        }));

        if (this.players.length > 0) {
          this.selected_player_index = 0;
          this.player_url = this.players[0].url;
          this.safe_player_url = this.sanitizer.bypassSecurityTrustResourceUrl(this.player_url!);
          this.StartPlayerLoadTimer();
        } else {
          this.player_url = null;
          this.safe_player_url = null;
          this.is_player_loading = false;
        }
      },
      error: (error: any) => {
        console.error('Ошибка плеера:', error);
        this.players = [];
        this.player_url = null;
        this.safe_player_url = null;
        this.is_player_loading = false;
      }
    });
  }

  SwitchPlayer(index: number): void {
    if (index < 0 || index >= this.players.length) {
      return;
    }

    if (index === this.selected_player_index) {
      return;
    }

    this.is_player_loading = true;
    this.selected_player_index = index;
    this.player_url = this.players[index].url;
    this.safe_player_url = this.sanitizer.bypassSecurityTrustResourceUrl(this.player_url);
    this.StartPlayerLoadTimer();
  }

  SwitchWatchingNow(): void {
    const user = this.service_state.GetCurrentUserData();
    if (!user) {
      this.ShowNotice('Смотрю сейчас', 'Войдите в аккаунт, чтобы добавить в список.');
      return;
    }
    if (!this.content) {
      return;
    }

    const item_key = this.BuildKey(this.content.type, this.content.id);
    this.service_get_data.SwitchWatchingNow(item_key).subscribe({
      next: (response: any) => {
        this.is_watching_now = response.active;
        if (response.active) {
          this.is_later = false;
          this.is_watched = false;
        }
      },
      error: (error: any) => console.error(error)
    });
  }

  SwitchLater(): void {
    const user = this.service_state.GetCurrentUserData();
    if (!user) {
      this.ShowNotice('Смотреть позже', 'Войдите в аккаунт, чтобы отложить на вечер.');
      return;
    }
    if (!this.content) {
      return;
    }

    const item_key = this.BuildKey(this.content.type, this.content.id);
    this.service_get_data.SwitchWatchLater(item_key).subscribe({
      next: (response: any) => {
        this.is_later = response.active;
        if (response.active) {
          this.is_watching_now = false;
          this.is_watched = false;
        }
      },
      error: (error: any) => console.error(error)
    });
  }

  SwitchWatched(event: Event): void {
    event.stopPropagation();

    const user = this.service_state.GetCurrentUserData();
    if (!user) {
      this.ShowNotice('Отметьте просмотренным', 'Войдите в аккаунт, чтобы отметить просмотренное.');
      return;
    }
    if (!this.content) {
      return;
    }

    const item_key = this.BuildKey(this.content.type, this.content.id);
    this.service_get_data.SwitchWatched(item_key).subscribe({
      next: (response: any) => {
        this.is_watched = response.active;
        if (response.active) {
          this.is_later = false;
          this.is_watching_now = false;
        }
      },
      error: (error: any) => console.error(error)
    });
  }

  CloseNotice(notice_id: number): void {
    const timer = this.notice_timers.get(notice_id);
    if (timer) {
      clearTimeout(timer);
      this.notice_timers.delete(notice_id);
    }

    const notice = this.notices.find(n => n.id === notice_id);
    if (!notice || notice.leaving) {
      return;
    }

    notice.leaving = true;
    notice.visible = false;

    setTimeout(() => {
      this.notices = this.notices.filter(n => n.id !== notice_id);

      if (this.pending_notice && this.notices.length < this.NOTICE_LIMIT) {
        const pending = this.pending_notice;
        this.pending_notice = null;
        this.ShowNotice(pending.title, pending.text);
      }
    }, this.NOTICE_LEAVE_DELAY);
  }

  private ShowNotice(title: string, text: string): void {
    if (this.notices.length >= this.NOTICE_LIMIT) {
      this.pending_notice = { title, text };
      const oldest = this.notices[this.notices.length - 1];
      if (!oldest.leaving) {
        this.CloseNotice(oldest.id);
      }
      return;
    }

    const notice_id = ++this.notice_id_counter;
    const notice: NoticeModel = { id: notice_id, title, text, visible: false, leaving: false };

    this.notices.unshift(notice);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        notice.visible = true;
      });
    });

    const timer = setTimeout(() => this.CloseNotice(notice_id), this.NOTICE_LIFETIME);
    this.notice_timers.set(notice_id, timer);
  }

  OnSelectContent(content: ContentModel): void {
    let content_type = content.type === 'tv-series' ? 'tv-series' : 'movie';
    this.router.navigate(['/content', content_type, content.id]);
  }

  get PaginatedComments(): CommentModel[] {
    const root_comments = this.comments.filter(c => !c.reply_to_id);
    const start = (this.comment_page - 1) * this.comments_per_page;
    return root_comments.slice(start, start + this.comments_per_page);
  }

  get TotalCommentPages(): number {
    const root_comments = this.comments.filter(c => !c.reply_to_id);
    return Math.ceil(root_comments.length / this.comments_per_page);
  }

  getReplies(parentId: string): CommentModel[] {
    const rootId = this.findRootId(parentId);
    return this.comments
      .filter(c => c.reply_to_id && this.findRootId(c.id) === rootId && c.id !== rootId)
      .sort((a, b) => a.date - b.date);
  }

  private findRootId(commentId: string): string {
    let current = this.comments.find(c => c.id === commentId);
    if (!current) {
      return commentId;
    }

    const visited = new Set<string>();
    while (current && current.reply_to_id) {
      if (visited.has(current.id)) break;
      visited.add(current.id);

      const parent = this.comments.find(c => c.id === current!.reply_to_id);
      if (!parent) {
        break;
      }
      current = parent;
    }

    return current ? current.id : commentId;
  }

  LoadComments(content_key: string): void {
    this.service_get_data.GetComments(content_key).subscribe({
      next: (comments) => {
        this.comments = comments;
        this.comment_page = 1;
      },
      error: (err) => console.error(err)
    });
  }

  StartReply(comment: CommentModel): void {
    this.reply_to_comment_id = comment.id;
    this.reply_to_author = comment.author;
    this.comment_text = '';
    this.editing_comment_id = null;
  }

  CancelReply(): void {
    this.reply_to_comment_id = null;
    this.reply_to_author = null;
  }

  SendComment(): void {
    const user = this.service_state.GetCurrentUserData();
    if (!user) {
      this.ShowNotice('Ошибка', 'Войдите в аккаунт, чтобы оставить комментарий.');
      return;
    }

    const text = this.comment_text.trim();
    if (!text) {
      return;
    }

    const content_key = this.BuildKey(this.content?.type, this.content?.id || 0);

    const payload = {
      text: text,
      reply_to_id: this.reply_to_comment_id,
      reply_to_author: this.reply_to_author
    };

    this.service_get_data.AddComment(content_key, payload).subscribe({
      next: (new_comment) => {
        this.comments.unshift(new_comment);
        this.comment_text = '';
        this.comment_page = 1;
        this.CancelReply();
      },
      error: (err) => console.error(err)
    });
  }

  DeleteComment(comment_id: string): void {
    this.delete_comment_id = comment_id;
  }

  CancelDeleteComment(): void {
    this.delete_comment_id = null;
  }

  ConfirmDeleteComment(): void {
    if (!this.delete_comment_id) {
      return;
    }

    const content_key = this.BuildKey(this.content?.type, this.content?.id || 0);
    this.service_get_data.DeleteComment(content_key, this.delete_comment_id).subscribe({
      next: () => {
        this.comments = this.comments.filter(c => c.id !== this.delete_comment_id);
        this.delete_comment_id = null;
      },
      error: (err) => console.error(err)
    });
  }

  StartEditComment(comment: CommentModel): void {
    this.editing_comment_id = comment.id;
    this.edit_comment_text = comment.text;
    this.CancelReply();
  }

  CancelEditComment(): void {
    this.editing_comment_id = null;
    this.edit_comment_text = '';
  }

  SaveEditComment(comment_id: string): void {
    const text = this.edit_comment_text.trim();
    if (!text) {
      return;
    }

    const content_key = this.BuildKey(this.content?.type, this.content?.id || 0);
    this.service_get_data.UpdateComment(content_key, comment_id, text).subscribe({
      next: (res) => {
        const comment = this.comments.find(c => c.id === comment_id);
        if (comment) comment.text = res.text;
        this.editing_comment_id = null;
      },
      error: (err) => console.error(err)
    });
  }

  NextCommentPage(): void {
    if (this.comment_page < this.TotalCommentPages) {
      this.comment_page++;
    }
  }

  PrevCommentPage(): void {
    if (this.comment_page > 1) {
      this.comment_page--;
    }
  }

  VoteComment(comment: CommentModel, type: 'like' | 'dislike'): void {
    const user = this.service_state.GetCurrentUserData();
    if (!user) {
      this.ShowNotice('Ошибка', 'Войдите в аккаунт, чтобы оценить комментарии.');
      return;
    }

    const content_key = this.BuildKey(this.content?.type, this.content?.id || 0);

    this.service_get_data.VoteComment(content_key, comment.id, type).subscribe({
      next: (res) => {
        comment.likes_count = res.likes_count;
        comment.dislikes_count = res.dislikes_count;

        if (res.user_vote === 'like') {
          if (!comment.likes.includes(user.id)) comment.likes.push(user.id);
          comment.dislikes = comment.dislikes.filter(id => id !== user.id);
        } else if (res.user_vote === 'dislike') {
          if (!comment.dislikes.includes(user.id)) comment.dislikes.push(user.id);
          comment.likes = comment.likes.filter(id => id !== user.id);
        } else {
          comment.likes = comment.likes.filter(id => id !== user.id);
          comment.dislikes = comment.dislikes.filter(id => id !== user.id);
        }
      },
      error: (err) => console.error(err)
    });
  }
}