import { CommonModule } from '@angular/common';
import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ServiceGetData } from '../../Services/service-get-data';
import { ContentModel } from '../../Models/ContentModel';
import { NewItems } from '../new-items/new-items';
import { ContentQueryModel } from '../../Models/ContentQueryModel';
import { FilterOptionsModel } from '../../Models/FilterOptionsModel';
import { ContentResponseModel } from '../../Models/ContentResponseModel';

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [CommonModule, FormsModule, NewItems],
  templateUrl: './main.html',
  styleUrl: './main.scss',
})
export class Main implements OnInit, OnDestroy {
  active_tab: string = 'movie';
  is_filter_open: boolean = false;
  sort_type: string = 'default';

  filter_type: string = '';
  selected_genre: string = '';
  selected_year: string = '';
  selected_country: string = '';
  director_search: string = '';
  actor_search: string = '';

  filtered_director_suggestions: string[] = [];
  filtered_actor_suggestions: string[] = [];

  genres: string[] = [];
  years: string[] = [];
  countries: string[] = [];

  paginated_list: ContentModel[] = [];

  is_loading = true;
  current_page = 1;
  items_per_page = 16;
  total_pages = 1;
  skeleton_items = Array.from({ length: 16 }, (_, i) => i);

  private items_request_id = 0;
  private options_request_id = 0;
  private director_suggestions_sub?: Subscription;
  private actor_suggestions_sub?: Subscription;
  private query_sub?: Subscription;

  constructor(
    private service_content: ServiceGetData,
    private router: Router,
    private route: ActivatedRoute
  ) { }

  ngOnInit(): void {
    this.query_sub = this.route.queryParams.subscribe(params => {
      this.active_tab = params['tab'] === 'tvSeries' ? 'tvSeries' : 'movie';
      this.is_filter_open = params['filter'] === 'true';
      this.sort_type = params['sort'] || 'default';
      this.filter_type = params['type'] || '';
      this.selected_genre = params['genre'] || '';
      this.selected_year = params['year'] || '';
      this.selected_country = params['country'] || '';
      this.director_search = params['director'] || '';
      this.actor_search = params['actor'] || '';
      this.current_page = params['page'] ? +params['page'] : 1;

      this.LoadItems();

      if (this.is_filter_open) {
        this.LoadFilterOptions();
      }
    });
  }

  ngOnDestroy(): void {
    this.director_suggestions_sub?.unsubscribe();
    this.actor_suggestions_sub?.unsubscribe();
    this.query_sub?.unsubscribe();
  }

  private UpdateUrl(): void {
    const queryParams: any = {
      tab: this.active_tab,
      page: this.current_page,
    };
    if (this.is_filter_open) {
      queryParams.filter = 'true';
      if (this.sort_type !== 'default') {
        queryParams.sort = this.sort_type;
      }
      if (this.filter_type) {
        queryParams.type = this.filter_type;
      }
      if (this.selected_genre) {
        queryParams.genre = this.selected_genre;
      }
      if (this.selected_year) {
        queryParams.year = this.selected_year;
      }
      if (this.selected_country) {
        queryParams.country = this.selected_country;
      }
      if (this.director_search) {
        queryParams.director = this.director_search;
      }
      if (this.actor_search) {
        queryParams.actor = this.actor_search;
      }
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: queryParams,
      replaceUrl: true
    });
  }

  @HostListener('document:click', ['$event.target'])
  OnDocumentClick(target_element: EventTarget | null): void {
    if (target_element instanceof HTMLElement && !target_element.closest('.filter-panel')) {
      this.filtered_director_suggestions = [];
      this.filtered_actor_suggestions = [];
    }
  }

  SetActiveTab(tab_name: string): void {
    this.active_tab = tab_name;
    this.is_filter_open = false;
    this.current_page = 1;
    this.UpdateUrl();
  }

  SwitchFilter(): void {
    this.is_filter_open = !this.is_filter_open;
    if (this.is_filter_open) {
      this.filter_type = '';
      this.sort_type = 'default';
      this.filtered_director_suggestions = [];
      this.filtered_actor_suggestions = [];
      this.director_search = '';
      this.actor_search = '';
      this.current_page = 1;
      this.UpdateUrl();
    } else {
      this.current_page = 1;
      this.UpdateUrl();
    }
  }

  private GetActiveType(): string {
    if (this.active_tab === 'tvSeries') {
      return 'tv-series';
    }
    return 'movie';
  }

  private LoadItems(): void {
    this.items_request_id++;
    let current_request_id = this.items_request_id;
    this.is_loading = true;

    let query_params: ContentQueryModel = {
      type: this.is_filter_open ? this.filter_type : this.GetActiveType(),
      page: this.current_page,
      limit: this.items_per_page
    };

    if (this.is_filter_open) {
      query_params.genre = this.selected_genre;
      query_params.year = this.selected_year;
      query_params.country = this.selected_country;
      query_params.director = this.director_search;
      query_params.actor = this.actor_search;
      query_params.sort = this.sort_type;
    }

    this.service_content.GetPaginatedContent(query_params).subscribe({
      next: (response: ContentResponseModel) => {
        if (current_request_id !== this.items_request_id) {
          return;
        }
        this.paginated_list = response.items || [];
        this.current_page = response.currentPage || 1;
        this.total_pages = Math.max(1, response.totalPages || 1);
        this.is_loading = false;
      },
      error: (error: any) => {
        if (current_request_id !== this.items_request_id) {
          return;
        }
        console.error(error);
        this.paginated_list = [];
        this.total_pages = 1;
        this.is_loading = false;
      }
    });
  }

  private LoadFilterOptions(): void {
    this.options_request_id++;
    let current_request_id = this.options_request_id;

    this.service_content.GetFilterOptions(this.filter_type).subscribe({
      next: (options: FilterOptionsModel) => {
        if (current_request_id !== this.options_request_id) {
          return;
        }
        this.genres = (options.genres || []).map(g => g.trim().charAt(0).toUpperCase() + g.trim().slice(1).toLowerCase());
        this.years = options.years || [];
        this.countries = (options.countries || []).map(c => c.trim().charAt(0).toUpperCase() + c.trim().slice(1).toLowerCase());

        let is_changed = false;
        if (this.selected_genre && !this.genres.includes(this.selected_genre)) {
          this.selected_genre = ''; is_changed = true;
        }
        if (this.selected_year && !this.years.includes(this.selected_year)) {
          this.selected_year = ''; is_changed = true;
        }
        if (this.selected_country && !this.countries.includes(this.selected_country)) {
          this.selected_country = ''; is_changed = true;
        }

        if (is_changed) {
          this.current_page = 1;
        }
      },
      error: (error: any) => console.error(error)
    });
  }

  UpdateFilterOptions(): void {
    this.CloseDropdowns();
    this.LoadFilterOptions();
  }

  OnDirectorInput(input_value: string): void {
    this.director_search = input_value;
    this.director_suggestions_sub?.unsubscribe();

    if (!input_value.trim()) {
      this.filtered_director_suggestions = [];
      return;
    }

    this.director_suggestions_sub = this.service_content
      .GetSuggestions('director', input_value, this.filter_type, 5)
      .subscribe({
        next: (suggestions: string[]) => this.filtered_director_suggestions = suggestions,
        error: () => this.filtered_director_suggestions = []
      });
  }

  OnActorInput(input_value: string): void {
    this.actor_search = input_value;
    this.actor_suggestions_sub?.unsubscribe();

    if (!input_value.trim()) {
      this.filtered_actor_suggestions = [];
      return;
    }

    this.actor_suggestions_sub = this.service_content
      .GetSuggestions('actor', input_value, this.filter_type, 5)
      .subscribe({
        next: (suggestions: string[]) => this.filtered_actor_suggestions = suggestions,
        error: () => this.filtered_actor_suggestions = []
      });
  }

  SelectSuggestion(suggestion_type: 'director' | 'actor', value: string): void {
    if (suggestion_type === 'director') {
      this.director_search = value;
      this.filtered_director_suggestions = [];
    } else {
      this.actor_search = value;
      this.filtered_actor_suggestions = [];
    }
  }

  CloseDropdowns(): void {
    (document.activeElement as HTMLElement)?.blur();
    this.filtered_director_suggestions = [];
    this.filtered_actor_suggestions = [];
  }

  ApplyFilters(): void {
    this.CloseDropdowns();
    this.current_page = 1;
    this.UpdateUrl();
  }

  ResetFilters(): void {
    this.filter_type = '';
    this.selected_genre = '';
    this.selected_year = '';
    this.selected_country = '';
    this.director_search = '';
    this.actor_search = '';
    this.sort_type = 'default';
    this.filtered_director_suggestions = [];
    this.filtered_actor_suggestions = [];
    this.current_page = 1;
    this.UpdateUrl();
  }

  OnSelectItem(item: ContentModel): void {
    let content_type = item.type || 'movie';
    if (item?.id) {
      this.router.navigate(['/content', content_type, item.id]);
    }
  }

  NextPage(): void {
    if (this.current_page < this.total_pages) {
      this.current_page++;
      this.UpdateUrl();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  BackPage(): void {
    if (this.current_page > 1) {
      this.current_page--;
      this.UpdateUrl();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  GetEmptyMessage(): string {
    if (this.active_tab === 'movie') {
      return 'Ой! Фильмы пока не найдены';
    }
    if (this.active_tab === 'tvSeries') {
      return 'Упс! Сериалы еще не добавлены';
    }
    return 'Ничего не найдено';
  }

  OnDirectorFocus(): void {
    this.filtered_actor_suggestions = [];
  }

  OnActorFocus(): void {
    this.filtered_director_suggestions = [];
  }
}