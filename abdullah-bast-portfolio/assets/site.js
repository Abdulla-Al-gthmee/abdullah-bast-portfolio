(function ($) {
  'use strict';

  const themeKey = 'abdullah-portfolio-theme';
  const root = document.documentElement;
  const $themeToggle = $('#theme-toggle');

  function setTheme(theme) {
    const light = theme === 'light';
    const label = light ? 'تشغيل الوضع الداكن' : 'تشغيل الوضع الفاتح';
    root.dataset.bsTheme = theme;
    $('meta[name="theme-color"]').attr('content', light ? '#f5f7fa' : '#000000');
    $themeToggle.attr({ 'aria-label': label, title: label });
    $themeToggle.find('i').toggleClass('bi-moon-stars', light).toggleClass('bi-sun', !light);
  }

  setTheme(root.dataset.bsTheme);
  $themeToggle.on('click', function () {
    const theme = root.dataset.bsTheme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    try {
      localStorage.setItem(themeKey, theme);
    } catch {
      // The theme remains active for this visit when storage is unavailable.
    }
  });

  const siteMenu = document.getElementById('site-menu');
  const menuToggle = document.querySelector('.navbar-toggler');
  const $navLinks = $('.site-menu .nav-link');
  $navLinks.on('click', function () {
    $navLinks.removeAttr('aria-current');
    $(this).attr('aria-current', 'location');
    if (siteMenu.classList.contains('show')) {
      const target = document.querySelector(this.hash);
      $(siteMenu).one('hidden.bs.collapse', function () {
        target.setAttribute('tabindex', '-1');
        target.focus();
      });
      bootstrap.Collapse.getOrCreateInstance(siteMenu, { toggle: false }).hide();
    }
  });
  $(siteMenu).on('keydown', function (event) {
    if (event.key === 'Escape' && siteMenu.classList.contains('show')) {
      bootstrap.Collapse.getOrCreateInstance(siteMenu, { toggle: false }).hide();
      menuToggle.focus();
    }
  });

  const projectGrid = document.getElementById('project-grid');
  const cardTemplate = document.getElementById('project-card-template');
  const projectsById = new Map(portfolioProjects.map((project) => [project.id, project]));
  const $filters = $('.filter-button');
  const $showMore = $('#show-more');
  const $showMoreWrap = $('#show-more-wrap');
  const $count = $('#project-count');
  const formatNumber = new Intl.NumberFormat('ar', { numberingSystem: 'arab' });
  const initialCount = 6;
  let selectedCategory = 'all';
  let showAll = false;

  function listItems(entries) {
    return entries.map((entry) => $('<li>').text(entry).get(0));
  }

  const projectCards = portfolioProjects.map((project) => {
    const $card = $(cardTemplate.content.firstElementChild.cloneNode(true));
    const $visual = $card.find('.project-visual').addClass('visual-' + project.visual);
    if (project.image) {
      $visual.empty().append($('<img>', { src: project.image, alt: '', loading: 'lazy' }));
    } else {
      $visual.find('i').addClass('bi-' + project.icon);
    }
    $card.find('.project-category').text(projectCategories[project.categories[0]]);
    $card.find('.project-title').text(project.title);
    $card.find('.project-description').text(project.summary);
    $card.find('.project-tags').append(listItems(project.tags));
    if (project.demo) $card.find('.project-demo').attr('href', project.demo).prop('hidden', false);
    $card.find('.project-open').attr({
      'data-project': project.id,
      'aria-label': 'تفاصيل مشروع ' + project.title
    });
    projectGrid.append($card.get(0));
    return { project, element: $card.get(0) };
  });

  function updateProjects() {
    const allCategories = selectedCategory === 'all';
    let matched = 0;
    let visible = 0;
    projectCards.forEach(({ project, element }) => {
      const matches = allCategories || project.categories.includes(selectedCategory);
      if (matches) matched += 1;
      element.hidden = !matches || (allCategories && !showAll && matched > initialCount);
      if (!element.hidden) visible += 1;
    });
    $filters.attr('aria-pressed', 'false').filter('[data-filter="' + selectedCategory + '"]').attr('aria-pressed', 'true');
    $count.text('عرض ' + formatNumber.format(visible) + ' من أصل ' + formatNumber.format(matched));
    $showMoreWrap.prop('hidden', !allCategories || matched <= initialCount);
    $showMore.attr('aria-expanded', showAll).empty().append(
      document.createTextNode(showAll ? 'عرض مشاريع أقل ' : 'عرض بقية المشاريع '),
      $('<i>', { class: 'bi bi-' + (showAll ? 'dash-lg' : 'plus-lg'), 'aria-hidden': 'true' })
    );
  }

  $filters.on('click', function () {
    const category = this.dataset.filter;
    if (selectedCategory === category) return;
    selectedCategory = category;
    showAll = false;
    updateProjects();
  });

  $showMore.on('click', function () {
    showAll = !showAll;
    updateProjects();
    if (showAll) {
      $(projectCards[initialCount].element).find('.project-open').get(0).focus();
    } else {
      this.scrollIntoView({ block: 'nearest' });
    }
  });

  updateProjects();

  const modalElement = document.getElementById('project-modal');
  const projectModal = bootstrap.Modal.getOrCreateInstance(modalElement);
  let modalOpener;

  $(projectGrid).on('click', '.project-open', function () {
    const project = projectsById.get(this.dataset.project);
    modalOpener = this;
    $('#modal-category').text(project.categories.map((category) => projectCategories[category]).join(' · '));
    $('#modal-title').text(project.title);
    $('#modal-description').text(project.description);
    $('#modal-points').empty().append(listItems(project.points));
    $('#modal-tags').empty().append(listItems(project.tags));
    $('#modal-demo').attr('href', project.demo ?? null);
    $('#modal-actions').prop('hidden', !project.demo);
    projectModal.show(this);
  });

  $(modalElement)
    .on('shown.bs.modal', function () {
      this.querySelector('.modal-close').focus();
    })
    .on('hidden.bs.modal', function () {
      modalOpener?.focus({ preventScroll: true });
    });

  const $form = $('#contact-form');
  const $status = $('#form-status');
  const fields = $form.find('input, textarea').toArray();
  const fieldNames = {
    name: 'الاسم',
    email: 'البريد الإلكتروني',
    subject: 'الموضوع',
    message: 'الرسالة'
  };

  function validateField(field) {
    const value = field.value.trim();
    let error = '';

    if (!value) {
      error = 'يرجى إدخال ' + fieldNames[field.name] + '.';
    } else if (field.type === 'email' && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value)) {
      error = 'أدخل بريدًا بصيغة صحيحة مثل name@example.com.';
    }

    $(field).toggleClass('is-invalid', Boolean(error));
    if (error) {
      $(field).attr('aria-invalid', 'true');
    } else {
      $(field).removeAttr('aria-invalid');
    }

    const feedback = document.getElementById(field.getAttribute('aria-describedby'));
    if (feedback.textContent !== error) feedback.textContent = error;
    return !error;
  }

  $form.on('input focusout', 'input, textarea', function () {
    $status.prop('hidden', true);
    validateField(this);
  });

  $form.on('submit', function (event) {
    event.preventDefault();
    $status.prop('hidden', true);
    const invalidFields = fields.filter((field) => !validateField(field));
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }

    const values = new FormData(this);
    const subject = values.get('subject').trim();
    const body = [
      'الاسم: ' + values.get('name').trim(),
      'البريد الإلكتروني: ' + values.get('email').trim(),
      '',
      values.get('message').trim().replace(/\r?\n/g, '\r\n')
    ].join('\r\n');
    const address = 'abady.o.b.2018@gmail.com';
    const draft = 'mailto:' + address + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    $status.text('أكمل الإرسال من تطبيق البريد. إذا لم تظهر المسودة، استخدم عنوان البريد المعروض.').prop('hidden', false);
    window.location.href = draft;
  });
})(window.jQuery);
