export default function RaritiesTab() {
  return (
    <section id="panel-rarities" className="panel active" aria-labelledby="rarity-title">
      <div className="hero compact">
        <span className="eyebrow">ECONOMIA / CATÁLOGO</span>
        <h1 id="rarity-title">
          Oficina de <em>raridades.</em>
        </h1>
        <p>
          O editor que você já usa agora está dentro da Central de Comando. As alterações continuam
          salvas com segurança.
        </p>
      </div>
      <div className="embedded">
        <iframe
          id="rarity-frame"
          title="Editor administrativo de raridades"
          data-src="/raridades"
          src="/raridades"
        />
      </div>
    </section>
  );
}
