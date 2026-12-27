# Browser clients. Shared behaviour under src/shared/ is used by the desktop
# and mobile view clients under src/desktop/ and src/mobile/. Static
# HTML/CSS/JS is staged under build/web; the Worker remains the only data path
# (local or remote by the page's meta tag).
#
# Targets:
#   learn-web-build          stage the clients, set the Worker URL, render the guide and icons
#   learn-web-test           run the shared client tests with Node's built-in runner
#   learn-web-illustrations        fetch and resize the images into build/media
#   learn-web-illustrations-deploy-local deploy them to the local R2 emulation
#   learn-web-illustrations-deploy-remote deploy them to the deployed bucket
#   learn-web-token                mint a local dev token into build/web/dev-login.html
#   learn-web-serve          stage and serve them on http://localhost:8001

set(WEB_SRC "${CMAKE_CURRENT_SOURCE_DIR}")
set(WEB_OUT "${CMAKE_BINARY_DIR}/web")
set(WEB_PORT 8001)
set(BIRDS_DEV_USER "ran" CACHE STRING "Account used by learn-web-token")
set(BIRDS_WEB_API "http://localhost:8787"
    CACHE STRING "Worker base URL embedded in the staged client")
set(USER_GUIDE "${BIRDS_ROOT}/learn/USER-MANUAL.md")
set(USER_GUIDE_TOOL "${BIRDS_ROOT}/learn/tools/build_user_guide.py")
set(WEB_API_TOOL "${BIRDS_ROOT}/learn/tools/set_web_api.py")
set(FAVICON_SOURCE "${BIRDS_ROOT}/book/data/assets/logo_circle.png")
set(FAVICON_TOOL "${BIRDS_ROOT}/learn/tools/build_favicon.py")

file(GLOB_RECURSE WEB_FILES CONFIGURE_DEPENDS
    "${WEB_SRC}/*.html"
    "${WEB_SRC}/src/*.js"
    "${WEB_SRC}/assets/*")
file(GLOB_RECURSE WEB_TESTS CONFIGURE_DEPENDS
    "${WEB_SRC}/tests/*.js"
    "${WEB_SRC}/src/shared/*.js")

# Remove only the staged client files, so the generated dev-login.html (a
# development credential) survives a restage. The source tree's tests and
# package.json stay out of the staged artifact. index.html is the selector and
# carries no Worker meta tag; both client pages get the API base rewritten.
add_custom_target(learn-web-build
    COMMAND "${CMAKE_COMMAND}" -E rm -rf
        "${WEB_OUT}/index.html" "${WEB_OUT}/desktop.html"
        "${WEB_OUT}/mobile.html" "${WEB_OUT}/src" "${WEB_OUT}/assets"
    COMMAND "${CMAKE_COMMAND}" -E make_directory "${WEB_OUT}"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WEB_SRC}/index.html" "${WEB_OUT}/index.html"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WEB_SRC}/desktop.html" "${WEB_OUT}/desktop.html"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WEB_SRC}/mobile.html" "${WEB_OUT}/mobile.html"
    COMMAND "${CMAKE_COMMAND}" -E copy_directory
        "${WEB_SRC}/src" "${WEB_OUT}/src"
    COMMAND "${CMAKE_COMMAND}" -E copy_directory
        "${WEB_SRC}/assets" "${WEB_OUT}/assets"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WEB_SRC}/ATTRIBUTION.md" "${WEB_OUT}/ATTRIBUTION.md"
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
        "${WEB_SRC}/illustrations.json" "${WEB_OUT}/illustrations.json"
    COMMAND "${Python3_EXECUTABLE}" "${WEB_API_TOOL}"
        --file "${WEB_OUT}/desktop.html"
        --file "${WEB_OUT}/mobile.html"
        --base "${BIRDS_WEB_API}"
    COMMAND "${Python3_EXECUTABLE}" "${USER_GUIDE_TOOL}"
        --source "${USER_GUIDE}" --out "${WEB_OUT}/user-guide.html"
    COMMAND "${Python3_EXECUTABLE}" "${FAVICON_TOOL}"
        --source "${FAVICON_SOURCE}" --out-dir "${WEB_OUT}/assets/icons"
    DEPENDS ${WEB_FILES} "${USER_GUIDE}" "${USER_GUIDE_TOOL}" "${WEB_API_TOOL}"
        "${FAVICON_SOURCE}" "${FAVICON_TOOL}"
    COMMENT "Staging the browser client in ${WEB_OUT}"
    VERBATIM)

if(NODE_EXECUTABLE)
    add_custom_target(learn-web-test
        COMMAND "${NODE_EXECUTABLE}" --test
        WORKING_DIRECTORY "${WEB_SRC}"
        DEPENDS ${WEB_TESTS}
        COMMENT "Running browser client tests"
        VERBATIM)
    add_test(
        NAME learn-web
        COMMAND "${NODE_EXECUTABLE}" --test
        WORKING_DIRECTORY "${WEB_SRC}")
else()
    add_custom_target(learn-web-test
        COMMAND "${CMAKE_COMMAND}" -E echo
            "Node.js is required for learn-web-test"
        COMMAND "${CMAKE_COMMAND}" -E false
        COMMENT "Node.js not found"
        VERBATIM)
endif()

add_custom_target(learn-web-illustrations
    COMMAND "${Python3_EXECUTABLE}"
        "${BIRDS_ROOT}/learn/tools/build_web_illustrations.py"
    DEPENDS
        "${BIRDS_DATA_OUT}/israel_birds_final.json"
        "${WEB_SRC}/illustrations.json"
        "${BIRDS_ROOT}/learn/tools/build_web_illustrations.py"
    COMMENT "Fetching and resizing bird illustrations into build/media"
    USES_TERMINAL
    VERBATIM)

add_custom_target(learn-web-illustrations-deploy-local
    COMMAND "${Python3_EXECUTABLE}"
        "${BIRDS_ROOT}/learn/tools/deploy_web_illustrations.py" --local
    DEPENDS learn-web-illustrations
    COMMENT "Deploying bird illustrations to the local R2 emulation"
    USES_TERMINAL
    VERBATIM)

add_custom_target(learn-web-illustrations-deploy-remote
    COMMAND "${Python3_EXECUTABLE}"
        "${BIRDS_ROOT}/learn/tools/deploy_web_illustrations.py" --remote
    DEPENDS learn-web-illustrations
    COMMENT "Deploying bird illustrations to the deployed bucket"
    USES_TERMINAL
    VERBATIM)

add_custom_target(learn-web-token
    COMMAND "${Python3_EXECUTABLE}"
        "${BIRDS_ROOT}/learn/tools/mint_token.py"
        --user "${BIRDS_DEV_USER}"
        --out "${WEB_OUT}/dev-login.html"
        --serve-url "http://localhost:${WEB_PORT}"
    DEPENDS learn-web-build
    COMMENT "Minting a local dev token for ${BIRDS_DEV_USER} (learn-web-token USER=... to override)"
    VERBATIM)

add_custom_target(learn-web-serve
    COMMAND "${Python3_EXECUTABLE}"
        "${BIRDS_ROOT}/learn/tools/serve_web.py"
        --directory "${WEB_OUT}" --port ${WEB_PORT}
    DEPENDS learn-web-build
    COMMENT "Serving the browser client on http://localhost:${WEB_PORT} (no-store)"
    USES_TERMINAL
    VERBATIM)
