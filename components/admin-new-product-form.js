'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { UploadCloud, X } from 'lucide-react';
import { createProduct } from '@/app/admin/actions';
import { saveProductPhoto } from '@/app/admin/image-actions';
import { galleryLimit, imageBytesLimit } from '@/lib/image-gallery';

export function AdminNewProductForm({ children }) {
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState([]);
  const [status, setStatus] = useState('');
  const [productId, setProductId] = useState(null);
  const picker = useRef(null);
  const router = useRouter();
  const editorPath = productId && `/admin/products/${productId}?saved=1#product-images`;

  function selectPhotos(selected) {
    if (status || productId) return;
    const next = [...files];
    const issues = [];
    for (const file of selected) {
      if (file.size === 0 || file.size > imageBytesLimit) {
        issues.push(`${file.name}: Choose a photo up to 2 MB.`);
      } else if (next.length >= galleryLimit) {
        issues.push(`You can select up to ${galleryLimit} photos.`);
        break;
      } else {
        next.push({ file, id: crypto.randomUUID() });
      }
    }
    setFiles(next);
    setErrors(issues);
  }

  async function save(event) {
    event.preventDefault();
    if (status) return;
    setErrors([]);
    setStatus('Saving product…');
    let id = productId;
    try {
      if (!id) {
        const result = await createProduct(new FormData(event.currentTarget));
        if (result.error) {
          setErrors([result.error]);
          setStatus('');
          return;
        }
        id = result.id;
        setProductId(id);
      }
      const failed = [];
      const issues = [];
      for (const [index, photo] of files.entries()) {
        setStatus(`Uploading photo ${index + 1} of ${files.length}…`);
        const upload = new FormData();
        upload.set('kind', 'upload');
        upload.set('id', photo.id);
        upload.set('photo', photo.file);
        const result = await saveProductPhoto(id, upload).catch(() => ({ error: 'Upload interrupted. Try again.' }));
        if (result.error) {
          failed.push(photo);
          issues.push(`${photo.file.name}: ${result.error}`);
        }
      }
      setFiles(failed);
      if (failed.length) {
        setErrors(issues);
        setStatus('');
        return;
      }
      const section = files.length ? '#product-images' : '#product-variants';
      router.replace(`/admin/products/${id}?saved=1${section}`);
    } catch {
      setErrors(['The request was interrupted. Check the Products list before trying again.']);
      setStatus('');
    }
  }

  return <form className="admin-edit-form" onSubmit={save}>
    <section className="admin-new-product-media" aria-labelledby="new-product-photos">
      <h3 id="new-product-photos">Product photos</h3>
      <div className="product-media-upload" onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        selectPhotos(Array.from(event.dataTransfer.files));
      }}>
        <UploadCloud size={26} aria-hidden="true"/>
        <div><strong>Drop photos here</strong><span>Up to {galleryLimit} JPEG, PNG or WebP files, 2 MB each</span></div>
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => {
          selectPhotos(Array.from(event.currentTarget.files));
          event.currentTarget.value = '';
        }}/>
        <button type="button" className="admin-secondary" disabled={!!status || !!productId || files.length >= galleryLimit} onClick={() => picker.current?.click()}>Upload photos</button>
      </div>
      {files.length > 0 && <ol className="admin-new-product-files">
        {files.map(({ file, id }, index) => <li key={id}>
          <span>{file.name}{index === 0 && !productId && <small>Cover photo</small>}</span>
          <button type="button" disabled={!!status || !!productId} className="admin-secondary" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, position) => position !== index))}><X size={16}/></button>
        </li>)}
      </ol>}
    </section>
    <fieldset className="admin-new-product-fields" disabled={!!status || !!productId}>{children}</fieldset>
    <div className="product-media-feedback" role="status">{status || (productId ? 'Product saved. You can retry the remaining photos or open the editor.' : '')}</div>
    {errors.length > 0 && <ul className="product-media-errors" role="alert">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
    <div className="admin-editor-actions">
      <button className="admin-primary" disabled={!!status}>{productId ? 'Retry photos' : 'Save product'}</button>
      <Link className="admin-secondary" href={editorPath || '/admin/products'}>{productId ? 'Open product editor' : 'Cancel'}</Link>
    </div>
  </form>;
}
