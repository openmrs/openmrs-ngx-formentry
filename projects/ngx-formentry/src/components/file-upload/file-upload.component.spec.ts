import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { DataSource } from '../../form-entry/question-models/interfaces/data-source';
import { FileUploadComponent } from './file-upload.component';
import { RemoteFileUploadModule } from './file-upload.module';

describe('FileUploadComponent zoneless async updates', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RemoteFileUploadModule, TranslateModule.forRoot()],
      providers: [provideZonelessChangeDetection()]
    }).compileComponents();
  });

  it('updates DOM when file upload resolves asynchronously without zone.js', async () => {
    const upload$ = new Subject<{ image: string }>();
    const dataSource = jasmine.createSpyObj<DataSource>('DataSource', [
      'searchOptions',
      'resolveSelectedValue',
      'fileUpload',
      'fetchFile'
    ]);
    dataSource.fileUpload.and.returnValue(upload$.asObservable());
    dataSource.fetchFile.and.returnValue(of('blob:uploaded-image'));

    const fixture = TestBed.createComponent(FileUploadComponent);
    fixture.componentInstance.dataSource = dataSource;
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('img')).toBeNull();

    fixture.componentInstance.upload(new Blob(['img'], { type: 'image/png' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.uploading).toBe(true);

    upload$.next({ image: 'uploaded-image-uuid' });
    upload$.complete();
    await fixture.whenStable();

    expect(fixture.componentInstance.uploading).toBe(false);
    expect(fixture.nativeElement.querySelector('img')).not.toBeNull();
  });
});
