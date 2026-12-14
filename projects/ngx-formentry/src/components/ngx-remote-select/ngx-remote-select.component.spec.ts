import { provideZonelessChangeDetection, Renderer2 } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgSelectComponent } from '@ng-select/ng-select';
import { of, Subject, throwError } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { NgxRemoteSelectModule } from './ngx-remote-select.module';

import { DataSource } from '../../form-entry/question-models/interfaces/data-source';
import { SelectOption } from '../../form-entry/question-models/interfaces/select-option';
import { RemoteSelectComponent } from './ngx-remote-select.component';

describe('RemoteSelectComponent', () => {
  const createComponent = () =>
    new RemoteSelectComponent(
      {} as Renderer2,
      { instant: (key: string) => key } as TranslateService
    );

  const createDataSource = (): jasmine.SpyObj<DataSource> => {
    const dataSource = jasmine.createSpyObj<DataSource>('DataSource', [
      'searchOptions',
      'resolveSelectedValue',
      'fileUpload',
      'fetchFile'
    ]);
    dataSource.searchOptions.and.returnValue(of([]));
    dataSource.resolveSelectedValue.and.returnValue(
      of({ value: 'diagnosis-uuid', label: 'Diagnosis' })
    );
    return dataSource;
  };

  // --- data source options plumbing ---

  it('passes control-specific options to searches on a shared data source', () => {
    const dataSource = createDataSource();
    const firstOptions = { conceptSourceUuid: 'source-a' };
    const secondOptions = { conceptSourceUuid: 'source-b' };
    const firstComponent = createComponent();
    const secondComponent = createComponent();

    firstComponent.dataSource = dataSource;
    firstComponent.dataSourceOptions = firstOptions;
    firstComponent.ngOnInit();
    secondComponent.dataSource = dataSource;
    secondComponent.dataSourceOptions = secondOptions;
    secondComponent.ngOnInit();

    expect(dataSource.searchOptions).toHaveBeenCalledWith('', firstOptions);
    expect(dataSource.searchOptions).toHaveBeenCalledWith('', secondOptions);
  });

  it('passes control-specific options when resolving a selected value', () => {
    const dataSource = createDataSource();
    const options = { conceptSourceUuid: 'source-a' };
    const component = createComponent();
    component.dataSource = dataSource;
    component.dataSourceOptions = options;

    component.writeValue('diagnosis-uuid');

    expect(dataSource.resolveSelectedValue).toHaveBeenCalledWith(
      'diagnosis-uuid',
      options
    );
  });

  it('uses explicit empty options instead of shared data source options', () => {
    const dataSource = createDataSource();
    dataSource.dataSourceOptions = { conceptSourceUuid: 'shared-source' };
    const component = createComponent();
    component.dataSource = dataSource;
    component.dataSourceOptions = {};

    component.ngOnInit();

    expect(dataSource.searchOptions).toHaveBeenCalledWith('', {});
  });

  it('falls back to data source options when no input is provided', () => {
    const dataSource = createDataSource();
    const options = { concept: 'concept-uuid' };
    dataSource.dataSourceOptions = options;
    const component = createComponent();
    component.dataSource = dataSource;

    component.ngOnInit();

    expect(dataSource.searchOptions).toHaveBeenCalledWith('', options);
  });

  // --- options pushed by the data source ---

  it('emits options the data source pushes after the initial load', () => {
    const dataSource = createDataSource();
    const changes = new Subject<SelectOption[]>();
    dataSource.dataFromSourceChanged = changes;
    const component = createComponent();
    component.dataSource = dataSource;
    component.ngOnInit();

    let emitted: SelectOption[];
    component.remoteOptions$.subscribe((options) => (emitted = options));
    expect(emitted).toEqual([]);

    const pushed = [{ value: 'fever-uuid', label: 'Persistent fever' }];
    changes.next(pushed);

    expect(emitted).toEqual(pushed);
  });

  // --- ControlValueAccessor contract ---

  it('creates an instance', () => {
    expect(createComponent()).toBeTruthy();
  });

  it('propagates the selected value to the parent form control', () => {
    const component = createComponent();
    const onChange = jasmine.createSpy('onChange');
    component.registerOnChange(onChange);

    component.selected('provider-uuid');

    expect(onChange).toHaveBeenCalledWith('provider-uuid');
  });

  it('marks the control as touched on selection', () => {
    const component = createComponent();
    const onTouched = jasmine.createSpy('onTouched');
    component.registerOnTouched(onTouched);

    component.selected('provider-uuid');

    expect(onTouched).toHaveBeenCalled();
  });

  it('resolves and displays a prepopulated value on writeValue', () => {
    const dataSource = createDataSource();
    const component = createComponent();
    component.dataSource = dataSource;

    component.writeValue('diagnosis-uuid');

    const resolved = { value: 'diagnosis-uuid', label: 'Diagnosis' };
    expect(dataSource.resolveSelectedValue).toHaveBeenCalled();
    expect(component.items).toEqual([resolved] as any);
    expect(component.selectedRemoteOptions).toEqual(resolved as any);
  });

  it('does not resolve when writeValue receives an empty value', () => {
    const dataSource = createDataSource();
    const component = createComponent();
    component.dataSource = dataSource;

    component.writeValue('');

    expect(dataSource.resolveSelectedValue).not.toHaveBeenCalled();
  });

  it('disables the inner control via setDisabledState', () => {
    const component = createComponent();

    component.setDisabledState(true);
    expect(component.disabled).toBe(true);

    component.setDisabledState(false);
    expect(component.disabled).toBe(false);
  });

  // --- error state: request failures are distinguishable from "no matches" ---

  it('flags a failed initial load instead of presenting it as no matches', () => {
    const dataSource = createDataSource();
    dataSource.searchOptions.and.returnValue(
      throwError(() => new Error('endpoint unreachable'))
    );
    const component = createComponent();
    component.dataSource = dataSource;
    component.ngOnInit();

    let emitted: any;
    component.remoteOptions$.subscribe((options) => (emitted = options));

    expect(component.loadFailed).toBe(true);
    expect(emitted).toEqual([]);
  });

  it('clears the load-failure flag when a load succeeds', () => {
    const dataSource = createDataSource();
    const component = createComponent();
    component.dataSource = dataSource;
    component.loadFailed = true;
    component.ngOnInit();

    component.remoteOptions$.subscribe();

    expect(component.loadFailed).toBe(false);
  });

  it('flags a failed saved-value resolution', () => {
    const dataSource = createDataSource();
    dataSource.resolveSelectedValue.and.returnValue(
      throwError(() => new Error('endpoint unreachable'))
    );
    const component = createComponent();
    component.dataSource = dataSource;

    component.writeValue('saved-uuid');

    expect(component.resolveFailed).toBe(true);
    expect(component.loading).toBe(false);
  });

  it('clears a stale resolution failure when the user selects a valid option', () => {
    const component = createComponent();
    component.resolveFailed = true;

    component.selected({ value: 'provider-uuid', label: 'Dr Valid' });

    expect(component.resolveFailed).toBe(false);
  });

  it('treats an undefined resolution result as a failure, not an empty success', () => {
    const dataSource = createDataSource();
    dataSource.resolveSelectedValue.and.returnValue(of(undefined as any));
    const component = createComponent();
    component.dataSource = dataSource;

    component.writeValue('saved-uuid');

    expect(component.resolveFailed).toBe(true);
    expect(component.selectedRemoteOptions).toBeUndefined();
    expect(component.loading).toBe(false);
  });

  it('keeps the resolution failure visible when the list load succeeds', () => {
    const dataSource = createDataSource();
    dataSource.resolveSelectedValue.and.returnValue(
      throwError(() => new Error('saved value gone'))
    );
    const component = createComponent();
    component.dataSource = dataSource;

    component.writeValue('saved-uuid');
    component.ngOnInit();
    component.remoteOptions$.subscribe();

    expect(component.loadFailed).toBe(false);
    expect(component.resolveFailed).toBe(true);
  });

  it('renders an empty option list instead of crashing when no data source resolves', () => {
    const component = createComponent();

    expect(() => component.ngOnInit()).not.toThrow();

    let emitted: any;
    component.remoteOptions$.subscribe((options) => (emitted = options));
    expect(emitted).toEqual([]);
  });
});

describe('RemoteSelectComponent template (error state)', () => {
  const dataSourceStub: any = {
    searchOptions: () => of([]),
    resolveSelectedValue: () => of(undefined)
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NgxRemoteSelectModule, TranslateModule.forRoot()]
    });
  });

  it('renders the load-failure message as an alert and hides it on recovery', () => {
    const fixture = TestBed.createComponent(RemoteSelectComponent);
    fixture.componentInstance.dataSource = dataSourceStub;
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.css('[role="alert"]'))).toBeNull();

    fixture.componentInstance.loadFailed = true;
    fixture.detectChanges();

    const alert = fixture.debugElement.query(By.css('[role="alert"]'));
    expect(alert).not.toBeNull();
    expect(alert.nativeElement.textContent).toContain('errorLoadingResults');
    expect(
      alert.nativeElement.classList.contains('ofe-remote-select-error')
    ).toBe(true);

    fixture.componentInstance.loadFailed = false;
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('[role="alert"]'))).toBeNull();
  });
});

describe('RemoteSelectComponent template (options pushed by the data source)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NgxRemoteSelectModule, TranslateModule.forRoot()]
    });
  });

  it('passes pushed options to the dropdown', () => {
    const changes = new Subject<SelectOption[]>();
    const dataSource = jasmine.createSpyObj<DataSource>('DataSource', [
      'searchOptions',
      'resolveSelectedValue',
      'fileUpload',
      'fetchFile'
    ]);
    dataSource.searchOptions.and.returnValue(of([]));
    dataSource.dataFromSourceChanged = changes;
    const fixture = TestBed.createComponent(RemoteSelectComponent);
    fixture.componentInstance.dataSource = dataSource;
    fixture.detectChanges();

    const pushed = [{ value: 'fever-uuid', label: 'Persistent fever' }];
    changes.next(pushed);
    fixture.detectChanges();

    const ngSelect: NgSelectComponent = fixture.debugElement.query(
      By.directive(NgSelectComponent)
    ).componentInstance;
    expect(ngSelect.items()).toEqual(pushed);
  });
});

describe('RemoteSelectComponent zoneless async updates', () => {
  const createAsyncDataSource = (
    resolve$: Subject<SelectOption | undefined>,
    search$: Subject<SelectOption[]>
  ): jasmine.SpyObj<DataSource> => {
    const dataSource = jasmine.createSpyObj<DataSource>('DataSource', [
      'searchOptions',
      'resolveSelectedValue',
      'fileUpload',
      'fetchFile'
    ]);
    dataSource.resolveSelectedValue.and.returnValue(resolve$.asObservable());
    dataSource.searchOptions.and.returnValue(search$.asObservable());
    return dataSource;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NgxRemoteSelectModule, TranslateModule.forRoot()],
      providers: [provideZonelessChangeDetection()]
    }).compileComponents();
  });

  it('renders resolved saved value and stops spinner without zone.js', async () => {
    const resolve$ = new Subject<SelectOption | undefined>();
    const search$ = new Subject<SelectOption[]>();
    const dataSource = createAsyncDataSource(resolve$, search$);

    const fixture = TestBed.createComponent(RemoteSelectComponent);
    fixture.componentInstance.dataSource = dataSource;
    await fixture.whenStable();

    fixture.componentInstance.writeValue('provider-uuid');
    await fixture.whenStable();

    const ngSelect: NgSelectComponent = fixture.debugElement.query(
      By.directive(NgSelectComponent)
    ).componentInstance;
    expect(ngSelect.loading()).toBe(true);

    resolve$.next({ value: 'provider-uuid', label: 'Dr Valid' });
    resolve$.complete();
    await fixture.whenStable();

    expect(ngSelect.loading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Dr Valid');
  });

  it('shows resolve error alert when saved value lookup fails asynchronously without zone.js', async () => {
    const resolve$ = new Subject<SelectOption | undefined>();
    const search$ = new Subject<SelectOption[]>();
    const dataSource = createAsyncDataSource(resolve$, search$);

    const fixture = TestBed.createComponent(RemoteSelectComponent);
    fixture.componentInstance.dataSource = dataSource;
    await fixture.whenStable();

    fixture.componentInstance.writeValue('missing-uuid');
    await fixture.whenStable();

    const ngSelect: NgSelectComponent = fixture.debugElement.query(
      By.directive(NgSelectComponent)
    ).componentInstance;
    expect(ngSelect.loading()).toBe(true);

    resolve$.error(new Error('not found'));
    await fixture.whenStable();

    const alert = fixture.debugElement.query(By.css('[role="alert"]'));
    expect(alert).not.toBeNull();
    expect(alert.nativeElement.textContent).toContain('errorLoadingResults');
  });

  it('shows load error alert when initial searchOptions fails asynchronously without zone.js', async () => {
    const resolve$ = new Subject<SelectOption | undefined>();
    const search$ = new Subject<SelectOption[]>();
    const dataSource = createAsyncDataSource(resolve$, search$);

    const fixture = TestBed.createComponent(RemoteSelectComponent);
    fixture.componentInstance.dataSource = dataSource;
    await fixture.whenStable();

    search$.error(new Error('network error'));
    await fixture.whenStable();

    const alert = fixture.debugElement.query(By.css('[role="alert"]'));
    expect(alert).not.toBeNull();
    expect(alert.nativeElement.textContent).toContain('errorLoadingResults');
  });
});
