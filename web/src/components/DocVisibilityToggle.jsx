import { useTranslation } from 'react-i18next';

/** Per-document choice: private (huluFund admins only) or public (listed on the fundraiser page). */
export default function DocVisibilityToggle({ isPublic, onChange, disabled, name }) {
  const { t } = useTranslation();
  const options = [
    { value: false, label: t('create.docPrivateShort'), hint: t('create.docPrivate') },
    { value: true, label: t('create.docPublicShort'), hint: t('create.docPublic') },
  ];

  return (
    <div
      className="doc-visibility"
      role="radiogroup"
      aria-label={t('create.docVisibilityLabel', { name })}
    >
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          role="radio"
          aria-checked={Boolean(isPublic) === opt.value}
          title={opt.hint}
          className={`doc-visibility-option${Boolean(isPublic) === opt.value ? ' is-selected' : ''}${
            opt.value ? ' is-public' : ' is-private'
          }`}
          disabled={disabled}
          onClick={() => {
            if (Boolean(isPublic) !== opt.value) onChange(opt.value);
          }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
