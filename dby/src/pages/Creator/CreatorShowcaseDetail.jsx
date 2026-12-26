import {DesignBook,GalleryZoom} from "../../components/DesignGalleryImages";
"use strict";

/**

 * =========================================================

 * DesignByYou — Creator Showcase Detail

 * Version 4.2 — Multi-Garment 2D/3D Showcase + 11-Region Shirt

 * =========================================================

 *

 * Supports:

 * - Responsive 2D image gallery

 * - Interactive read-only 3D T-Shirt previews

 * - Interactive read-only 3D Hoodie previews

 * - Interactive read-only 3D Skirt previews

 * - Interactive read-only 3D Cargo Pants previews

 * - Interactive read-only 3D Button-Up Shirt previews

 * - Automatic garment detection and labels

 * - Multi-image selection for Fashion Editor

 * - Open in Fashion Editor with existing permissions

 * - Role-specific Creator and Designer actions

 *

 * Public preview data does not expose private project

 * contents or editable 3D artwork layer stacks.

 * =========================================================

 */

import React, {

  Suspense,

  useEffect,

  useLayoutEffect,

  useMemo,

  useRef,

  useState,

} from "react";

import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import {

  ArrowLeft,

  ArrowRight,

  Box,


  CalendarDays,

  Check,

  ChevronLeft,

  ChevronRight,


  Image as ImageIcon,

  Layers3,

  Loader2,

  MapPin,

  MousePointer2,

  Palette,

  Rotate3D,

  ShieldCheck,

  Sparkles,

  Star,

  Tag,

  UserRound,

  Share2,

} from "lucide-react";

import API from "../../api/axios";
import "./ShowcaseDetail.css";
import { getClothingTemplate } from "../sketches/templates/ClothingTemplates.js";
import { getGarment3DConfig } from "../sketches/templates/GarmentTemplateRegistry.js";

// Load WebGL only when the user opens a 3D preview.

import ToolHandoffAction from "../../components/ToolHandoffAction";
import { useAuth } from "../../context/AuthContext.helpers.js";
import ToolBookingAction from "../../components/ToolBookingAction";
import TryOnButton from "./TryOnButton";

const ShowcaseGarment3D = React.lazy(() => import("./ShowcaseGarment3D"));

/* =========================================================

   UI STYLES

========================================================= */

const BUTTON_FOCUS =

  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0b0b0b]";

const GOLD_BUTTON = `inline-flex w-full items-center justify-center gap-2 rounded-md bg-action px-5 py-3.5 text-xs font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_FOCUS}`;

const OUTLINE_BUTTON = `inline-flex items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-line hover:bg-subtle dark:text-muted ${BUTTON_FOCUS}`;

const PANEL =

  "rounded-md border border-line bg-surface";

/* =========================================================

   SUPPORTED 3D GARMENTS

   These identifiers must match preview_3d.model returned

   by the Showcase backend.

   Future garments can be registered here after their

   GLB viewers and backend preview support are ready.

========================================================= */

function get3DGarmentConfig(item) {
  const model = item?.preview_3d?.model;
  if (typeof model !== "string") return null;
  const template = getClothingTemplate(model);
  const model3D = getGarment3DConfig(model);
  if (!template || !model3D?.url) return null;
  return {
    label: template.label,
    tabLabel: `3D ${template.label}`,
  };
}

/* =========================================================

   HELPERS

========================================================= */

function cleanText(value, fallback = "") {

  const text = String(value ?? "").trim();

  return text || fallback;

}

function isGalleryImageId(value) {

  return (

    typeof value === "string" &&

    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(

      value,

    )

  );

}

function isRequestCanceled(error) {

  return (

    error?.code === "ERR_CANCELED" ||

    error?.name === "CanceledError" ||

    error?.name === "AbortError"

  );

}

function isDesignerOwned(item) {

  return (

    item?.owner_role === "designer" ||

    item?.can_book_designer === true ||

    item?.can_book_designer === "true"

  );

}

function isPublicImageUrl(value) {

  if (typeof value !== "string" || !value) {

    return false;

  }

  try {

    const url = new URL(value);

    return (

      url.protocol === "https:" ||

      (url.protocol === "http:" &&

        ["localhost", "127.0.0.1"].includes(url.hostname))

    );

  } catch {

    return false;

  }

}

function getShowcaseImages(item) {

  if (!item || typeof item !== "object") {

    return [];

  }

  const rows = Array.isArray(item.images) ? item.images : [];

  const normalized = rows

    .map((image, originalIndex) => {

      const url = cleanText(

        typeof image === "string" ? image : image?.image_url || image?.url,

      );

      if (!isPublicImageUrl(url)) {

        return null;

      }

      const order = Number(

        typeof image === "object" ? image?.display_order : NaN,

      );

      return {

        id:

          image && typeof image === "object" && image.id

            ? String(image.id)

            : `gallery-${originalIndex}`,

        url,

        position:

          Number.isInteger(order) && order > 0 ? order : originalIndex + 1,

        label:image?.image_label,
        originalIndex,

      };

    })

    .filter(Boolean)

    .sort(

      (a, b) => a.position - b.position || a.originalIndex - b.originalIndex,

    );

  const used = new Set();

  const images = normalized

    .filter(({ url }) => {

      if (used.has(url)) {

        return false;

      }

      used.add(url);

      return true;

    })

    .slice(0, 6);

  if (images.length) {

    return images;

  }

  const fallback = cleanText(item.watermarked_preview_url || item.preview_url);

  return isPublicImageUrl(fallback)

    ? [

        {

          id: "legacy-cover",

          url: fallback,

          position: 1,

          originalIndex: 0,

        },

      ]

    : [];

}

function formatPublishedDate(value) {

  if (!value) {

    return "Recently";

  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {

    return "Recently";

  }

  return new Intl.DateTimeFormat(undefined, {

    month: "long",

    year: "numeric",

  }).format(date);

}

function bookingUrlFor(item) {

  if (!isDesignerOwned(item) || !item?.designer_id || !item?.design_id) {

    return null;

  }

  const query = new URLSearchParams({

    designer_id: String(item.designer_id),

    design_id: String(item.design_id),
    design_title: item.title || "Untitled design",

  });

  return `/creator/bookings/new?${query.toString()}`;

}

/* =========================================================

   LOADING / ERROR SCREENS

========================================================= */

function LoadingScreen() {

  return (

    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 bg-canvas text-ink dark:text-muted">

      <Loader2

        size={36}

        className="animate-spin text-action"

        aria-hidden="true"

      />

      <p className="text-xs font-semibold uppercase tracking-normal">

        Loading Showcase

      </p>

    </main>

  );

}

function ErrorScreen({ message, showcaseRoute, onRetry }) {

  return (

    <main className="flex min-h-[70vh] items-center justify-center bg-canvas px-4 py-16">

      <div className={`${PANEL} w-full max-w-md p-4 text-center sm:p-4`}>

        <Sparkles

          size={35}

          className="mx-auto text-action"

          aria-hidden="true"

        />

        <h1 className="mt-5 font-sans text-2xl text-ink">

          Showcase Item Unavailable

        </h1>

        <p

          role="alert"

          className="mt-3 text-sm leading-6 text-muted"

        >

          {message || "This Showcase design is unavailable."}

        </p>

        <button type="button" onClick={onRetry} className={`${OUTLINE_BUTTON} mt-5`}>Try again</button>
        <Link to={showcaseRoute} className={`${GOLD_BUTTON} mt-3`}>

          <ArrowLeft size={16} />

          Return to Showcase

        </Link>

      </div>

    </main>

  );

}

/* =========================================================

   MAIN COMPONENT

========================================================= */

export default function CreatorShowcaseDetail({ audience = "creator" }) {
  const { user } = useAuth();
  const isCreator = audience === "creator";
  const { state: detailState } = useLocation();
  const gallery = "/" + audience + "/designs";
  const galleryReturn = detailState?.gallery === gallery && typeof detailState?.query === "string";
  const showcaseRoute = galleryReturn ? gallery + detailState.query : isCreator ? "/creator/showcase" : "/designer/explore";
  const [retry, setRetry] = useState(0);
  const [shareFeedback, setShareFeedback] = useState("");
  const [failedImage, setFailedImage] = useState(null);
  const [previewError, setPreviewError] = useState("");

  const { slug } = useParams();

  const navigate = useNavigate();

  const [item, setItem] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [openingEditor, setOpeningEditor] = useState(false);

  const [editorError, setEditorError] = useState("");

  // Preview state

  const [previewMode, setPreviewMode] = useState("3d");

  // 2D gallery state

  const [single,setSingle]=useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const [selectedImageIds, setSelectedImageIds] = useState([]);

  const touchStartXRef = useRef(null);

  /* =====================================================

     DERIVED SHOWCASE DATA

  ===================================================== */

  const showcaseImages = useMemo(() => getShowcaseImages(item), [item]);
  const coverIndex = Math.max(0, showcaseImages.findIndex(
    image => image.url === (item?.watermarked_preview_url || item?.preview_url),
  ));

  const hasGallery = showcaseImages.length > 1;

  // Supports T-Shirt, Hoodie, Skirt, Pants, and Button-Up Shirt.

  // Only trusted, registered model IDs enable the 3D tab.

  const garment3DConfig = get3DGarmentConfig(item);

  const has3D = Boolean(garment3DConfig);

  const is3D = has3D && previewMode === "3d";

  const garment3DName = garment3DConfig?.label || "Garment";

  const garment3DTabLabel = garment3DConfig?.tabLabel || "3D Garment";

  const currentImage =

    showcaseImages[activeImageIndex] || showcaseImages[0] || null;

  const currentImageId = isGalleryImageId(currentImage?.id)

    ? currentImage.id

    : null;

  const selectedImages = showcaseImages.filter(

    (image) =>

      isGalleryImageId(image.id) && selectedImageIds.includes(image.id),

  );

  const selectedCount = selectedImages.length;

  const selectableIds = showcaseImages

    .filter((image) => isGalleryImageId(image.id))

    .map((image) => image.id);

  const selectedImageNumber = Math.min(

    activeImageIndex + 1,

    showcaseImages.length,

  );

  const designerOwned = isDesignerOwned(item);

  const ownerName =

    cleanText(item?.owner_name) ||

    cleanText(item?.designer_name) ||

    "DesignByYou Creator";

  const ownerAvatar =

    cleanText(item?.owner_avatar) || cleanText(item?.designer_avatar);

  const bookingUrl = isCreator ? bookingUrlFor(item) : null;

  const rating = Number.parseFloat(item?.designer_avg_rating);

  const designerRating =

    designerOwned && Number.isFinite(rating) && rating > 0 ? rating : null;

  const rawBookings = Number.parseInt(item?.total_completed_bookings, 10);

  const completedBookings =

    designerOwned && Number.isInteger(rawBookings) && rawBookings > 0

      ? rawBookings

      : 0;

  const canOpenInEditor = isCreator && Boolean(cleanText(item?.design_id));

  const tags = Array.isArray(item?.tags) ? item.tags.filter(Boolean) : [];

  const editorActionLabel = is3D

    ? "Open in Fashion Editor"

    : selectedCount > 1

      ? `Open ${selectedCount} Images in Fashion Editor`

      : selectedCount === 1

        ? "Open Selected Image in Fashion Editor"

        : hasGallery

          ? `Edit Image ${selectedImageNumber} in Fashion Editor`

          : "Open in Fashion Editor";

  /* =====================================================

     RESET STATE WHEN DESIGN CHANGES

  ===================================================== */

  useLayoutEffect(() => {

    setPreviewMode("3d");
    setFailedImage(null);
    setPreviewError("");
    setShareFeedback("");

    setSingle(false);
    setActiveImageIndex(coverIndex);

    setSelectedImageIds([]);

  }, [slug, item?.design_id, coverIndex]);

  useLayoutEffect(() => {

    const scrollToTop = () =>

      window.scrollTo({

        top: 0,

        left: 0,

        behavior: "instant",

      });

    scrollToTop();

    const frame = window.requestAnimationFrame(scrollToTop);

    return () => window.cancelAnimationFrame(frame);

  }, [slug, loading]);

  /* =====================================================

     FETCH PUBLIC SHOWCASE ITEM

  ===================================================== */

  useEffect(() => {

    const controller = new AbortController();

    async function loadItem() {

      if (!slug) {

        setItem(null);

        setError("The requested Showcase item is invalid.");

        setLoading(false);

        return;

      }

      setLoading(true);

      setError("");

      setEditorError("");

      setItem(null);

      try {

        const response = await API.get(

          `/creator-showcase/item/${encodeURIComponent(slug)}`,

          {

            signal: controller.signal,

          },

        );

        if (controller.signal.aborted) {

          return;

        }

        const record = response?.data?.data;

        if (!record) {

          throw new Error("The Showcase item could not be loaded.");

        }

        setItem(record);

      } catch (requestError) {

        if (controller.signal.aborted || isRequestCanceled(requestError)) {

          return;

        }

        if (import.meta.env.DEV) {

          console.error(

            "Creator Showcase detail request failed:",

            requestError,

          );

        }

        setError(

          requestError?.response?.status === 404

            ? "This Showcase design is no longer available."

            : requestError?.response?.data?.message ||

                requestError?.message ||

                "Unable to load this design right now.",

        );

      } finally {

        if (!controller.signal.aborted) {

          setLoading(false);

        }

      }

    }

    void loadItem();

    return () => controller.abort();

  }, [slug, retry]);

  /* =====================================================

     2D IMAGE GALLERY HANDLERS

  ===================================================== */

  const changeImage = (direction) => {

    if (openingEditor || showcaseImages.length < 2) {

      return;

    }

    setActiveImageIndex(

      (index) =>

        (index + direction + showcaseImages.length) % showcaseImages.length,

    );

    setEditorError("");

  };

  const onImageKeyDown = (event) => {

    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {

      return;

    }

    event.preventDefault();

    changeImage(event.key === "ArrowLeft" ? -1 : 1);

  };

  const onImageTouchStart = (event) => {

    touchStartXRef.current = event.changedTouches?.[0]?.clientX ?? null;

  };

  const onImageTouchEnd = (event) => {

    const startX = touchStartXRef.current;

    touchStartXRef.current = null;

    const endX = event.changedTouches?.[0]?.clientX;

    if (startX === null || !hasGallery || !Number.isFinite(endX)) {

      return;

    }

    const delta = endX - startX;

    if (Math.abs(delta) >= 45) {

      changeImage(delta < 0 ? 1 : -1);

    }

  };

  const toggleImageSelection = (id) => {

    if (openingEditor || !isGalleryImageId(id)) {

      return;

    }

    setSelectedImageIds((previous) =>

      previous.includes(id)

        ? previous.filter((existing) => existing !== id)

        : [...previous, id].slice(0, 6),

    );

    setEditorError("");

  };

  /* =====================================================

     OPEN DESIGN IN FASHION EDITOR

  ===================================================== */

  const handleOpenInEditor = async () => {
    if (!canOpenInEditor) return;

    if (openingEditor) {

      return;

    }

    const designId = cleanText(item?.design_id);

    if (!designId) {

      setEditorError(

        "This Showcase design cannot be opened in Fashion Editor.",

      );

      return;

    }

    // In 3D mode, open the garment design itself,

    // not an image selected in the 2D gallery.

    //

    // The server enforces access and determines

    // whether an original or private copy is used.

    const requestedIds = is3D ? [] : selectedImages.map((image) => image.id);

    if (!is3D && hasGallery && requestedIds.length === 0 && !currentImageId) {

      setEditorError(

        "The gallery image cannot be identified. Refresh and try again.",

      );

      return;

    }

    const payload =

      requestedIds.length > 1

        ? {

            image_ids: requestedIds,

          }

        : requestedIds.length === 1

          ? {

              image_id: requestedIds[0],

            }

          : !is3D && currentImageId

            ? {

                image_id: currentImageId,

              }

            : {};

    setEditorError("");

    setOpeningEditor(true);

    try {

      const response = await API.post(

        `/creators/showcase/${encodeURIComponent(designId)}/open-in-editor`,

        payload,

      );

      const record = response?.data?.data || {};

      // Confirm that the backend handled the full

      // multi-image selection before navigating.

      if (requestedIds.length > 1) {

        const returned = Array.isArray(record.source_image_ids)

          ? record.source_image_ids.map(String)

          : [];

        if (

          returned.length !== requestedIds.length ||

          !requestedIds.every((id) => returned.includes(id))

        ) {

          throw new Error(

            "Multi-image opening needs the updated creatorController.js backend. " +

              "The server has not confirmed your selection.",

          );

        }

      }

      const projectId = cleanText(record.project_id || record.id);

      if (!/^[1-9]\d*$/.test(projectId)) {

        throw new Error("The Fashion Editor project ID was not returned.");

      }

      navigate(`/creator/fashion-editor/${encodeURIComponent(projectId)}`);

    } catch (requestError) {

      if (import.meta.env.DEV) {

        console.error(

          "Open Showcase design in Fashion Editor failed:",

          requestError,

        );

      }

      const status = requestError?.response?.status;

      const serverMessage = requestError?.response?.data?.message;

      setEditorError(

        status === 401

          ? "Please sign in again to open this design in Fashion Editor."

          : status === 403

            ? serverMessage ||

              "Only Creator accounts can open Showcase designs in Fashion Editor."

            : status === 404

              ? serverMessage || "This Showcase design is no longer available."

              : status === 409

                ? serverMessage ||

                  "This Showcase source is no longer available."

                : serverMessage ||

                  requestError?.message ||

                  "This design could not be opened in Fashion Editor right now.",

      );

    } finally {

      setOpeningEditor(false);

    }

  };

  useEffect(() => {
    const previous = document.title;
    document.title = item?.title ? `${item.title} | DesignByYou` : "Showcase | DesignByYou";
    return () => { document.title = previous; };
  }, [item?.title]);

  const shareDesign = async () => {
    const url = new URL(`/${audience}/showcase/${encodeURIComponent(slug)}`, window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: item?.title || "Showcase design", url });
      else { await navigator.clipboard.writeText(url); setShareFeedback("Link copied"); }
    } catch (error) {
      if (error?.name !== "AbortError") setShareFeedback("Could not share. Copy the page address instead.");
    }
  };

  /* =====================================================

     LOADING AND ERROR STATES

  ===================================================== */

  if (loading) {

    return <LoadingScreen />;

  }

  if (error || !item) {

    return <ErrorScreen message={error} showcaseRoute={showcaseRoute} onRetry={() => setRetry(value => value + 1)} />;

  }

  /* =====================================================

     RENDER

  ===================================================== */

  return (

    <main className="showcase-detail min-h-screen overflow-x-hidden bg-canvas pb-20 text-ink">

      {/* =================================================

          HEADER / BREADCRUMB

      ================================================= */}

      <div className="showcase-detail-toolbar z-30 border-b border-line bg-subtle sm:top-20">

        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">

          <Link

            to={showcaseRoute} state={galleryReturn ? { restore: detailState.restore } : undefined}

            className={`inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-muted hover:text-action ${BUTTON_FOCUS}`}

          >

            <ArrowLeft size={16} className="shrink-0" />

            <span className="truncate">{galleryReturn ? "Back to Design Gallery" : "Back to Showcase"}</span>

          </Link>

          <button type="button" onClick={shareDesign} className={OUTLINE_BUTTON}><Share2 size={16} />{shareFeedback === "Link copied" ? "Link copied" : "Share"}</button>


        </div>

        {shareFeedback && <p role="status" className="mx-auto max-w-[1240px] px-4 pb-3 text-sm text-muted">{shareFeedback}</p>}

      </div>

      {/* =================================================

          MAIN CONTENT

      ================================================= */}

      <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-6 sm:pt-9 lg:px-8">

        {/* Design heading */}

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">

          <div className="min-w-0 max-w-4xl">

            <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-normal text-action">

              <Sparkles size={13} />

              Community Showcase

            </p>

            <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">

              {item.title || "Untitled Design"}

            </h1>

            {bookingUrl && <div className="mt-2 flex flex-wrap items-center gap-3 lg:hidden">
              <span className="min-w-0 break-words text-sm text-muted">By {ownerName}</span>
              <DesignBook url={bookingUrl} src={!is3D && hasGallery ? currentImage?.url : null} className="inline-flex items-center gap-2 rounded-md bg-action px-3 text-sm font-semibold text-on-action"/>
            </div>}

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">

              <span className="inline-flex items-center gap-2">

                <CalendarDays size={14} />

                Published {formatPublishedDate(item.created_at)}

              </span>

              {item.category_name && (

                <span className="inline-flex items-center gap-2">

                  <Layers3 size={14} />

                  {item.category_name}

                </span>

              )}

              {item.style_category && (

                <span className="inline-flex items-center gap-2">

                  <Palette size={14} />

                  {item.style_category}

                </span>

              )}

            </div>

          </div>

          {has3D && (

            <span className="inline-flex items-center gap-2 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action">

              <Box size={15} />

              Interactive 3D {garment3DName}

            </span>

          )}

        </div>

        <div className="showcase-detail-content">

          {/* =============================================

              DESIGN PREVIEW COLUMN

          ============================================= */}

          <div className="showcase-detail-preview-column">

            <section

              className={`${PANEL} showcase-detail-preview min-w-0 overflow-hidden p-3 sm:p-4`}

              aria-label="Design preview"

            >

              {/* 2D / 3D preview switching */}

              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 sm:mb-4">

                <div

                  className="inline-flex w-full rounded-md bg-subtle p-1 sm:w-auto"

                  role="group"

                  aria-label="Showcase preview mode"

                >

                  <button

                    type="button"

                    aria-pressed={!is3D}

                    onClick={() => setPreviewMode("2d")}

                    className={`inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-xs font-bold transition sm:flex-none ${BUTTON_FOCUS} ${

                      !is3D

                        ? "bg-surface text-ink dark:bg-subtle"

                        : "text-muted hover:text-ink"

                    }`}

                  >

                    <ImageIcon size={16} />

                    Images

                  </button>

                  {has3D && (

                    <button

                      type="button"

                      aria-pressed={is3D}

                      onClick={() => setPreviewMode("3d")}

                      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-xs font-bold transition sm:flex-none ${BUTTON_FOCUS} ${

                        is3D

                          ? "bg-action text-on-action"

                          : "text-muted hover:text-ink"

                      }`}

                    >

                      <Box size={16} />

                      {garment3DTabLabel}

                    </button>

                  )}

                </div>

                <p className="text-xs text-muted">

                  {is3D

                    ? `Interactive ${garment3DName} · Read-only`

                    : `${showcaseImages.length} ${

                        showcaseImages.length === 1 ? "image" : "images"

                      }`}

                </p>

                {isCreator && !isDesignerOwned(item) && currentImage?.url && <ToolBookingAction tool="Uploaded design" src={currentImage.url} />}
                {isCreator && <TryOnButton categoryHint={is3D ? item.preview_3d?.model : item.category_name} bookingUrl={bookingUrl} key={item.slug} className={OUTLINE_BUTTON} imageUrl={currentImage?.url}
                  renderSnapshot={(is3D || (!currentImage?.url && has3D)) ? (ready, failed) => <ShowcaseGarment3D preview={item.preview_3d} onSnapshot={ready} onError={failed} /> : undefined} />}
                {!is3D && currentImage?.url && <a href={currentImage.url} target="_blank" rel="noopener noreferrer" className={OUTLINE_BUTTON}>Open full image</a>}

              </div>

              {designerOwned && hasGallery && !is3D && <div className="mb-3 flex items-center justify-between gap-2 text-sm">
                <strong>{showcaseImages.length} views</strong>
                <GalleryZoom images={showcaseImages} index={activeImageIndex} change={changeImage}/>
                <button type="button" className="min-h-11 text-action underline" onClick={()=>setSingle(!single)}>{single?"Compare images":"View selected image"}</button>
              </div>}
              {designerOwned && hasGallery && !is3D && !single ?
                <div aria-label="Compare design images" className="grid grid-cols-2 gap-2 sm:gap-4">{showcaseImages.map((image,i)=>
                  <button key={image.id} type="button" aria-pressed={activeImageIndex===i}
                    onClick={()=>{setActiveImageIndex(i);setSingle(true);setFailedImage(null);}}
                    className={"min-w-0 overflow-hidden rounded-xl border-2 border-transparent bg-subtle text-left aria-pressed:border-action "+(showcaseImages.length%2 && !i?"col-span-2":"")}>
                    <img src={image.url} alt={item.title+" view "+(i+1)} loading={i>1?"lazy":"eager"} decoding="async" className="aspect-[4/5] max-h-[54vh] w-full object-contain"/>
                    <span className="flex flex-wrap justify-between gap-2 p-2 text-xs font-semibold sm:p-3">{image.label && image.label!=="Other"?image.label:"View "+(i+1)}
                      {i===activeImageIndex && <span className="text-action">Selected</span>}</span>
                  </button>)}</div> :


              <div className="showcase-detail-viewer relative min-w-0 overflow-hidden rounded-md bg-subtle dark:bg-surface">

                {is3D ? (

                  <Suspense

                    fallback={

                      <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">

                        <Loader2

                          className="animate-spin text-action"

                          size={28}

                        />

                        Loading 3D {garment3DName}…

                      </div>

                    }

                  >

                    <ShowcaseGarment3D preview={item.preview_3d} onError={() => { setPreviewMode("2d"); setPreviewError("3D preview unavailable. You can still view the design images."); }} />

                  </Suspense>

                ) : (

                  <div

                    className="relative flex h-full w-full items-center justify-center"

                    role={hasGallery ? "region" : undefined}

                    aria-label={

                      hasGallery

                        ? "Showcase image gallery. Use left and right arrow keys."

                        : undefined

                    }

                    tabIndex={hasGallery ? 0 : undefined}

                    onKeyDown={hasGallery ? onImageKeyDown : undefined}

                    onTouchStart={hasGallery ? onImageTouchStart : undefined}

                    onTouchEnd={hasGallery ? onImageTouchEnd : undefined}

                  >

                    {currentImage?.url && failedImage !== currentImage.url ? (

                      <img

                        src={currentImage.url}
                        onError={() => setFailedImage(currentImage.url)}

                        alt={`${

                          item.title || "Showcase design"

                        } — image ${selectedImageNumber} of ${showcaseImages.length}`}

                        loading="eager"

                        decoding="async"

                        className="h-full w-full select-none object-contain"

                      />

                    ) : (

                      <div className="flex flex-col items-center gap-3 text-muted">

                        <ImageIcon size={44} />

                        <span className="text-sm">

                          Image preview unavailable

                        </span>

                      </div>

                    )}

                    {hasGallery && (

                      <>

                        <button

                          type="button"

                          aria-label="Previous gallery image"

                          onClick={() => changeImage(-1)}

                          className={`absolute left-3 top-1/2 grid h-9 w-10 -translate-y-1/2 place-items-center rounded-md bg-black/70 text-ink transition hover:bg-action hover:text-on-action sm:left-5 ${BUTTON_FOCUS}`}

                        >

                          <ChevronLeft size={21} />

                        </button>

                        <button

                          type="button"

                          aria-label="Next gallery image"

                          onClick={() => changeImage(1)}

                          className={`absolute right-3 top-1/2 grid h-9 w-10 -translate-y-1/2 place-items-center rounded-md bg-black/70 text-ink transition hover:bg-action hover:text-on-action sm:right-5 ${BUTTON_FOCUS}`}

                        >

                          <ChevronRight size={21} />

                        </button>

                        <span

                          aria-live="polite"

                          className="absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-black/70 px-3 py-1.5 text-xs font-semibold text-ink"

                        >

                          {selectedImageNumber} / {showcaseImages.length}

                        </span>

                      </>

                    )}

                    <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/65 px-3 py-1.5 text-[11px] text-ink">

                      <ShieldCheck size={13} className="text-action" />

                      Showcase Preview

                    </span>

                  </div>

                )}

              </div>

              }
              {previewError && <p role="status" className="mt-3 text-sm text-muted">{previewError}</p>}

              {/* Preview footer */}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">

                <span className="inline-flex items-center gap-1.5">

                  {is3D ? <Rotate3D size={14} /> : <ImageIcon size={14} />}

                  {is3D

                    ? `Drag to rotate the ${garment3DName.toLowerCase()}; use the camera buttons for front and back.`

                    : "Published design imagery"}

                </span>

                <span>{designerOwned ? "Designer Work" : "Creator Work"}</span>

              </div>

            </section>

          <aside className="showcase-detail-sidebar">
            <section className={`${PANEL} p-4`}>
              <p className="text-xs text-muted">Designed by</p>
              <div className="mt-3 flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-subtle">
                  {ownerAvatar && isPublicImageUrl(ownerAvatar) ? <img src={ownerAvatar} alt="" className="h-full w-full object-cover" /> : <UserRound size={22} />}
                </div>
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-semibold">{ownerName}</h2>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted"><ShieldCheck size={13} />{designerOwned ? "Approved designer" : "Creator"}</p>
                </div>
              </div>
              {designerOwned && <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted">
                <span className="inline-flex items-center gap-1"><Star size={14} />{designerRating ? designerRating.toFixed(1) : "New designer"}</span>
                <span>{completedBookings} completed bookings</span>
                {item.city && <span className="inline-flex items-center gap-1"><MapPin size={13} />{item.city}</span>}
              </div>}
              {(bookingUrl || canOpenInEditor || (isCreator && currentImage)) && <div className="mt-5 space-y-3 border-t border-line pt-5">
                {bookingUrl && <div className="hidden space-y-2 lg:block">
                  <DesignBook url={bookingUrl} src={!is3D && hasGallery ? currentImage?.url : null} className={GOLD_BUTTON}/>
                  <p className="text-xs leading-5 text-muted">This design will be included with your booking request.</p>
                </div>}
                {canOpenInEditor && <>
                  <button type="button" disabled={openingEditor} onClick={handleOpenInEditor}
                    className={bookingUrl ? `${OUTLINE_BUTTON} w-full` : GOLD_BUTTON}>
                    {openingEditor ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <MousePointer2 size={16} className="shrink-0" />}
                    <span>{openingEditor ? "Opening editor…" : editorActionLabel}</span>
                  </button>
                  <p className="text-xs leading-5 text-muted">Continue in your private workspace. Other creators’ published designs stay unchanged.</p>
                </>}
                {isCreator && currentImage && <ToolHandoffAction key={currentImage.url} aiOnly owner={user?.id}
                  options={[{ label: "Selected gallery image", src: currentImage.url }]} />}
                {editorError && <p role="alert" className="rounded-md bg-canvas p-3 text-sm text-action dark:bg-subtle">{editorError}</p>}
              </div>}
              {designerOwned && item.designer_bio && <details className="mt-5 border-t border-line pt-4">
                <summary className="cursor-pointer text-sm font-medium">About the designer</summary>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted">{item.designer_bio}</p>
              </details>}
            </section>
            <Link to={showcaseRoute} className={`${OUTLINE_BUTTON} mt-4 w-full`}>Explore more designs<ArrowRight size={14} /></Link>
          </aside>

            {/* =========================================

                2D IMAGE GALLERY

            ========================================= */}

            {!is3D && hasGallery && (

              <section

                className={`${PANEL} showcase-detail-gallery p-4`}

                aria-label="Gallery images and editor selection"

              >

                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

                  <div>

                    <h2 className="text-sm font-bold">Explore the gallery</h2>

                    <p

                      aria-live="polite"

                      className="mt-1 text-xs text-muted"

                    >

                      {selectedCount

                        ? `${selectedCount} image${

                            selectedCount === 1 ? "" : "s"

                          } selected for Fashion Editor`

                        : isCreator ? "Select a thumbnail to view it; tick boxes to edit multiple images." : "Select a thumbnail to view the image."}

                    </p>

                  </div>

                  {isCreator && <div className="flex gap-2">

                    <button

                      type="button"

                      onClick={() => {

                        setSelectedImageIds(selectableIds.slice(0, 6));

                        setEditorError("");

                      }}

                      disabled={openingEditor || selectableIds.length === 0}

                      className={`${OUTLINE_BUTTON} disabled:opacity-40`}

                    >

                      Select All

                    </button>

                    <button

                      type="button"

                      onClick={() => {

                        setSelectedImageIds([]);

                        setEditorError("");

                      }}

                      disabled={openingEditor || selectedCount === 0}

                      className={`${OUTLINE_BUTTON} disabled:opacity-40`}

                    >

                      Clear

                    </button>

                  </div>}

                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">

                  {showcaseImages.map((image, index) => {

                    const selectable = isCreator && isGalleryImageId(image.id);

                    const checked =

                      selectable && selectedImageIds.includes(image.id);

                    return (

                      <div

                        key={`${image.id}-${index}`}

                        className="relative min-w-0"

                      >

                        <button

                          type="button"

                          disabled={openingEditor}

                          aria-label={`View image ${index + 1}`}

                          aria-pressed={activeImageIndex === index}

                          onClick={() => {

                            setActiveImageIndex(index);
                            setSingle(true);

                            setEditorError("");

                          }}

                          className={`block aspect-square w-full overflow-hidden rounded-md border-2 bg-subtle transition dark:bg-surface ${BUTTON_FOCUS} ${

                            activeImageIndex === index

                              ? "border-line ring-2 ring-action"

                              : "border-line hover:border-line"

                          }`}

                        >

                          <img

                            src={image.url}

                            alt={`Design thumbnail ${index + 1}`}

                            loading="lazy"

                            decoding="async"

                            className="h-full w-full object-contain"

                          />

                        </button>

                        {selectable && (

                          <label className="absolute left-1 top-1 flex cursor-pointer items-center gap-1 rounded-md bg-black/75 px-1.5 py-1 text-[10px] font-semibold text-ink sm:left-2 sm:top-2">

                            <input

                              type="checkbox"

                              checked={checked}

                              disabled={openingEditor}

                              onChange={() => toggleImageSelection(image.id)}

                              aria-label={`Select gallery image ${

                                index + 1

                              } for Fashion Editor`}

                              className="h-3.5 w-3.5 accent-action"

                            />

                            <span className="hidden sm:inline">

                              {checked ? "Selected" : "Select"}

                            </span>

                            {checked && (

                              <Check size={11} className="sm:hidden" />

                            )}

                          </label>

                        )}

                      </div>

                    );

                  })}

                </div>

                {isCreator && <p className="mt-3 text-xs text-muted">

                  Maximum 6 images per editing session. Original Showcase

                  designs remain unchanged.

                </p>}

              </section>

            )}

            {/* =========================================

                CONCEPT AND DESIGN INFORMATION

            ========================================= */}

            <section className={`${PANEL} showcase-detail-description space-y-6 p-4`}>

              <div>

                <h2 className="flex items-center gap-2 text-sm font-bold">

                  <Sparkles size={16} className="text-action" />

                  About this design

                </h2>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted">

                  {item.description ||

                    "No design description has been provided."}

                </p>

              </div>

              {tags.length > 0 && (

                <div className="border-t border-line pt-5">

                  <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-muted">

                    Tags

                  </h3>

                  <div className="flex flex-wrap gap-2">

                    {tags.map((tag, index) => (

                      <span

                        key={`${tag}-${index}`}

                        className="inline-flex items-center gap-1.5 rounded-md bg-subtle px-3 py-1.5 text-xs text-muted"

                      >

                        <Tag size={12} />

                        {String(tag)}

                      </span>

                    ))}

                  </div>

                </div>

              )}

            </section>

          </div>

          {/* =============================================

              OWNER AND ACTIONS SIDEBAR

          ============================================= */}



        </div>

      </div>

    </main>

  );

}
