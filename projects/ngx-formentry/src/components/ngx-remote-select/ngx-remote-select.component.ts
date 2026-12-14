import {
  ChangeDetectorRef,
  Component,
  OnInit,
  Input,
  forwardRef,
  Optional,
  Output,
  EventEmitter,
  Renderer2,
  OnDestroy
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { concat, EMPTY, merge, Observable, of, Subject } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  finalize,
  switchMap,
  take,
  tap
} from 'rxjs/operators';
import { SelectOption } from '../../form-entry/question-models/interfaces/select-option';

import { DataSource } from '../../form-entry/question-models/interfaces/data-source';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'ofe-remote-select',
  templateUrl: 'remote-select.component.html',
  styleUrls: ['./remote-select.component.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RemoteSelectComponent),
      multi: true
    }
  ],
  standalone: false
})
export class RemoteSelectComponent
  implements OnInit, ControlValueAccessor, OnDestroy {
  @Input() dataSource: DataSource;
  remoteOptions$: Observable<SelectOption[]>;
  remoteOptionsLoading = false;
  remoteOptionInput$ = new Subject<string>();
  selectedRemoteOptions: SelectOption;
  items = [];
  value = [];
  loading = false;
  // Load failures and saved-value resolution failures are tracked separately so a
  // successful list load cannot silently clear the alert for a saved value that
  // failed to resolve (the two requests race on edit-mode init).
  loadFailed = false;
  resolveFailed = false;
  searchText = '';
  notFoundMsg = this.translate.instant('matchNotFound');
  @Input() placeholder = this.translate.instant('search');
  @Input() componentID: string;
  @Input() dataSourceOptions?: Record<string, unknown>;
  @Input() disabled = false;
  @Input() theme = 'dark';
  @Input() invalid = 'false';
  @Output() done: EventEmitter<any> = new EventEmitter<any>();

  // Results come from server-side typeahead searches. Concept search matches
  // synonyms and index terms whose display label may not contain the typed
  // text, so ng-select must not re-filter results by label.
  keepServerResults = () => true;

  constructor(
    private renderer: Renderer2,
    private translate: TranslateService,
    @Optional() private cdr?: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.loadOptions();
  }

  // this is the initial value set to the component
  public writeValue(value: any) {
    if (value && value !== '') {
      if (this.dataSource) {
        this.loading = true;
        this.cdr?.markForCheck();
        this.dataSource
          .resolveSelectedValue(value, this.effectiveDataSourceOptions())
          .subscribe(
            (result: any) => {
              // An undefined result means the stored value no longer resolves
              // (for example a retired entry): surface it as a failure rather
              // than silently showing an empty selection.
              if (result) {
                this.items = [result];
                this.selectedRemoteOptions = result;
                this.resolveFailed = false;
              } else {
                this.resolveFailed = true;
              }
              this.loading = false;
              this.cdr?.markForCheck();
            },
            (error) => {
              this.loading = false;
              this.resolveFailed = true;
              this.cdr?.markForCheck();
            }
          );
      }
    }
  }
  // registers 'fn' that will be fired when changes are made
  // this is how we emit the changes back to the form
  public registerOnChange(fn: any) {
    this.propagateChange = fn;
  }

  // registers 'fn' fired when the control is touched so the parent control's
  // touched/validation state stays in sync with user interaction
  public registerOnTouched(fn: any) {
    this.propagateTouched = fn;
  }

  // called by Angular reactive forms when the bound control is enabled/disabled
  public setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
  }
  // change events from the textarea
  onChange(event) {
    this.propagateChange(event.id);
    this.propagateTouched();
    // .....
    // update the form
    // this.propagateChange(this.data);
  }
  selected(event) {
    // Picking a valid option supersedes any earlier saved-value resolution
    // failure, so the error state must not outlive the recovery.
    this.resolveFailed = false;
    this.propagateChange(event);
    this.propagateTouched();
  }

  compareItems = (item, selected) => {
    if (item.value && selected.value) {
      return item.value === selected.value;
    }
    return false;
  };

  // the method set in registerOnChange, it is just
  // a placeholder for a method that takes one parameter,
  // we use it to emit changes back to the form
  private propagateChange = (change: any) => {};
  private propagateTouched = () => {};

  trackByFn(item: SelectOption) {
    return item.value;
  }

  private loadOptions() {
    // A question can name a data source that was never registered (for example the
    // built-in endpoint source when the consumer provides no HttpClient). Degrade to
    // an empty option list instead of crashing the form render.
    if (!this.dataSource) {
      this.remoteOptions$ = of([]);
      return;
    }
    const searchResults$ = concat(
      this.dataSource
        .searchOptions('', this.effectiveDataSourceOptions())
        // concat only subscribes to the typeahead stream once the initial
        // load completes, and not every datasource completes its observable
        ?.pipe(
          take(1),
          tap(() => {
            this.loadFailed = false;
            this.cdr?.markForCheck();
          }),
          // A request failure is not the same as a successful empty search:
          // surface it through loadFailed so the control can show an error
          // state instead of a misleading "no matches".
          catchError((error) => {
            console.error('Error loading initial options:', error);
            this.loadFailed = true;
            this.cdr?.markForCheck();
            return of([]);
          })
        ) ?? of([]), // default items
      this.remoteOptionInput$.pipe(
        distinctUntilChanged(),
        tap(() => {
          this.loading = true;
          this.cdr?.markForCheck();
        }),
        switchMap((term) =>
          this.dataSource
            .searchOptions(term, this.effectiveDataSourceOptions())
            .pipe(
              tap(() => {
                this.loadFailed = false;
                this.cdr?.markForCheck();
              }),
              catchError((error) => {
                console.error('Error loading options:', error);
                this.loadFailed = true;
                this.cdr?.markForCheck();
                return of([]);
              }),
              finalize(() => {
                this.loading = false;
                this.cdr?.markForCheck();
              })
            )
        )
      )
    );
    // Some data sources replace their options without a search, for example a
    // cascading select whose options depend on another question's answer.
    this.remoteOptions$ = merge(
      searchResults$,
      this.dataSource.dataFromSourceChanged ?? EMPTY
    );
  }

  private effectiveDataSourceOptions(): Record<string, unknown> {
    return this.dataSourceOptions ?? this.dataSource?.dataSourceOptions ?? {};
  }

  ngOnDestroy() {
    this.remoteOptionInput$.complete();
  }
}
