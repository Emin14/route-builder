# Route Builder

Локальный в браузере редактор маршрутов: загружает `.docx`, извлекает список точек и позволяет менять порядок на iPhone и компьютере.

## Запуск

```bash
npm install
npm run dev
```

Откройте адрес Vite в Safari на iPhone или на компьютере.

## Сборка

```bash
npm run build
npm run preview
```

## GitHub Pages

1. Создайте отдельный GitHub-репозиторий.
2. Загрузите этот проект в ветку `main`.
3. В Settings → Pages выберите `GitHub Actions`.
4. Workflow `.github/workflows/deploy.yml` опубликует папку `dist`.

Word-файлы обрабатываются в браузере и не отправляются на сервер. Состояние текущего маршрута хранится в `localStorage` этого браузера.
