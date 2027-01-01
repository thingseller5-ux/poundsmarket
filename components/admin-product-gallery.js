'use client';

import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, UploadCloud } from 'lucide-react';
import { saveProductPhoto } from '@/app/admin/image-actions';
import { galleryLimit, imageBytesLimit } from '@/lib/image-gallery';

export function AdminProductGallery({ productId, photos: initialPhotos, variants, fallback }) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState([]);
  const picker = useRef(null);

  async function send(kind, fields) {
    const form = new FormData();
    form.set('kind', kind);
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    try {
      const result = await saveProductPhoto(productId, form);
      if (result.photos) setPhotos(result.photos);
      return result.error || '';
    } catch {
      return 'The request failed. Refresh the page before retrying.';
    }
  }

  async function upload(files) {
    if (!files.length || busy || photos.length >= galleryLimit) return;
    const available = galleryLimit - photos.length;
    const skipped = files.length > available ? [`Only ${available} photo slots are available. Extra files were skipped.`] : [];
    let saved = 0;
    setErrors([]);
    setMessage('');
    for (const [index, file] of files.slice(0, available).entries()) {
      setBusy(`Uploading photo ${index + 1} of ${Math.min(files.length, available)}…`);
      const error = file.size > imageBytesLimit ? 'The file exceeds 2 MB.' : await send('upload', { photo: file });
      if (error) skipped.push(`${file.name}: ${error}`);
      else saved++;
    }
    setBusy('');
    setErrors(skipped);
    if (saved) setMessage(`Uploaded ${saved} ${saved === 1 ? 'photo' : 'photos'}.`);
  }

  async function edit(kind, photo, fields = {}) {
    if (busy) return;
    if (kind === 'remove' && !window.confirm('Remove this photo from the product?')) return;
    setBusy('Saving gallery…');
    setMessage('');
    setErrors([]);
    const error = await send(kind, { id: photo.id, ...fields });
    setBusy('');
    if (error) setErrors([error]);
    else setMessage(kind === 'remove' ? 'Photo removed.' : 'Gallery saved.');
  }

  return <section id="product-images" className="admin-panel product-media" aria-labelledby="product-images-heading">
    <div className="admin-panel-title">
      <h2 id="product-images-heading"><ImagePlus size={19}/> Product photos</h2>
      <span className="product-media-count">{photos.length} / {galleryLimit} photos</span>
    </div>
    <div className="product-media-body">
      <div className="product-media-upload" onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        void upload(Array.from(event.dataTransfer.files));
      }}>
        <UploadCloud size={26} aria-hidden="true"/>
        <div><strong>Drop photos here</strong><span>JPEG, PNG or WebP · up to 2 MB each</span></div>
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => {
          const files = Array.from(event.currentTarget.files);
          event.currentTarget.value = '';
          void upload(files);
        }}/>
        <button type="button" className="admin-primary" disabled={!!busy || photos.length >= galleryLimit} onClick={() => picker.current?.click()}>
          Upload photos
        </button>
      </div>
      <div className="product-media-feedback" role="status">{busy || message}</div>
      {errors.length > 0 && <ul className="product-media-errors" role="alert">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
      {photos.length === 0 && <div className="product-media-empty">
        {fallback && <img src={fallback} alt="Current storefront image" width="56" height="56"/>}
        <p>{fallback ? 'The existing image will be used until you upload a cover photo.' : 'The first photo you upload becomes the cover.'}</p>
      </div>}
      {photos.length > 0 && <ol className="product-media-grid">
        {photos.map((photo, index) => <li key={photo.id} className="product-media-card">
          <a className="product-media-preview" href={photo.src} target="_blank" rel="noreferrer" aria-label={`Open photo ${index + 1}`}>
            <img src={photo.src} alt={photo.alt} loading="lazy"/>
            {index === 0 && <span><Star size={13}/> Cover</span>}
          </a>
          <div className="product-media-toolbar">
            <button type="button" title="Move earlier" aria-label={`Move photo ${index + 1} earlier`} disabled={!!busy || index === 0} onClick={() => edit('earlier', photo)}><ArrowLeft size={16}/></button>
            <button type="button" title="Move later" aria-label={`Move photo ${index + 1} later`} disabled={!!busy || index === photos.length - 1} onClick={() => edit('later', photo)}><ArrowRight size={16}/></button>
            <button type="button" title="Set as cover" aria-label={`Set photo ${index + 1} as cover`} disabled={!!busy || index === 0} onClick={() => edit('cover', photo)}><Star size={16}/></button>
            <button type="button" title="Remove photo" aria-label={`Remove photo ${index + 1}`} disabled={!!busy} onClick={() => edit('remove', photo)}><Trash2 size={16}/></button>
          </div>
          <details className="product-media-details">
            <summary>Photo details</summary>
            <form onSubmit={event => {
              event.preventDefault();
              const fields = Object.fromEntries(new FormData(event.currentTarget));
              void edit('details', photo, fields);
            }}>
              <label>Alt text<input name="alt" maxLength={160} defaultValue={photo.alt} placeholder="Describe this photo"/></label>
              {variants.length > 0 && <label>Variant<select name="variant" defaultValue={photo.variant_id ?? ''}>
                <option value="">All variants</option>
                {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.name}{variant.active ? '' : ' (hidden)'}</option>)}
              </select></label>}
              <button className="admin-secondary" disabled={!!busy}>Save details</button>
            </form>
          </details>
        </li>)}
      </ol>}
    </div>
  </section>;
}
