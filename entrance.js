(() => {
  const app = document.getElementById("app");
  if (!app) return;
  const entrance = `<span class="eyebrow">Spring Boots · Chan Airgun Shooting Range</span>
    <h1>Your academy <span>workspace.</span></h1>
    <p>Spring Boots and Chan Airgun Shooting Range share one space for attendance, achievements, coaching notes and fee records.</p>
    <div class="academy-showcase">
      <div class="showcase-card"><div class="showcase-image"><img src="./spring-boots.jpg" alt="Spring Boots logo"></div><span class="showcase-label">Dance academy</span><strong>Spring Boots</strong></div>
      <div class="showcase-card"><div class="showcase-image"><img src="./chan-airgun-entrance.jpg" alt="Chan Airgun Shooting Range logo"></div><span class="showcase-label">Academy</span><strong>Chan Airgun Shooting Range</strong></div>
    </div>`;
  function updateEntrance() {
    const hero = app.querySelector(".auth-layout .hero-copy");
    if (hero && !hero.querySelector(".academy-showcase")) hero.innerHTML = entrance;
    const welcome = app.querySelector(".auth-card .eyebrow");
    if (welcome && welcome.textContent.trim() === "Welcome to CRC") welcome.textContent = "Academy portal";
    const brand = app.querySelector(".brand");
    const brandName = brand && brand.querySelector(".brand-name");
    if (brandName && brandName.textContent.trim() === "CRC") {
      brand.innerHTML = `<span class="academy-brand-logos"><img src="./spring-boots.jpg" alt=""><img src="./chan-airgun-entrance.jpg" alt=""></span><span><span class="brand-name">Spring Boots &amp; Chan Airgun Shooting Range</span><span class="brand-sub">Academy portal</span></span>`;
    }
  }
  const observer = new MutationObserver(() => {
    observer.disconnect();
    updateEntrance();
    observer.observe(app, {childList:true, subtree:true});
  });
  updateEntrance();
  observer.observe(app, {childList:true, subtree:true});
})();
